import Link from "next/link";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { Pagination } from "@/components/ui/misc";
import { CATEGORY_LABELS, VERIFICATION_LABELS, confirmationAge, type ListingCategory, type VerificationLevel } from "@/lib/marketplace";
import { LAGOS_LGAS } from "@/lib/lagos";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { adminListListings, adminListQuery, adminListingStats } from "@/server/services/listing-admin";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Listings" };

const SOURCE_LABELS: Record<string, string> = { landlord: "Landlord", admin_entry: "Admin entry", bulk_import: "Bulk import", partner_import: "Partner import" };

function Bars({ title, rows, labelFor = (s: string) => s }: { title: string; rows: { label: string; n: number }[]; labelFor?: (s: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        {rows.some((r) => r.n > 0) ? (
          <ul className="space-y-2 text-sm">
            {rows.map((r) => (
              <li key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3">
                <span className="truncate text-ink-700">{labelFor(r.label)}</span>
                <span className="h-2 rounded-full bg-cream-200"><span className="block h-2 rounded-full bg-emerald-600" style={{ width: `${(r.n / max) * 100}%` }} /></span>
                <span className="tabular font-semibold text-ink-900">{r.n}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-500">No live listings yet.</p>}
      </CardBody>
    </Card>
  );
}

export default async function AdminListings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const sp = await searchParams;
  const q = adminListQuery.parse({ status: sp.status || undefined, lga: sp.lga || undefined, q: sp.q || undefined, source: sp.source || undefined, page: sp.page });
  const [s, list] = await Promise.all([adminListingStats(actor), adminListListings(actor, q)]);
  const qs = (page: number) => `/admin/listings?${new URLSearchParams(Object.entries({ ...q, page: String(page) }).filter(([, v]) => v != null && v !== "") as [string, string][]).toString()}`;

  return (
    <>
      <PageHeader
        title="Listings"
        description="Every property record on Homebase: what's live, what's waiting and where data quality needs attention. Counts only include genuine records."
        actions={
          <>
            <Link href="/admin/listings/new" className={buttonClass("primary")}>Add a listing</Link>
            <Link href="/admin/listings/import" className={buttonClass("outline")}>Bulk import</Link>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total submitted" value={s.totalSubmitted} hint={`${s.drafts} drafts not yet submitted`} />
        <Stat label="Published" value={s.published} tone="positive" />
        <Stat label="Pending review" value={s.pending} tone={s.pending ? "warning" : "default"} hint={<Link href="/admin/listings/moderation" className="font-semibold text-emerald-700 hover:underline">Open review queue</Link>} />
        <Stat label="Verified (all checks)" value={s.verified} hint={`${s.partlyChecked} partly checked`} />
        <Stat label="Rejected" value={s.rejected} />
        <Stat label="Unavailable" value={s.unavailable} hint="Paused or let" />
        <Stat label="Expired" value={s.expired} tone={s.expired ? "warning" : "default"} hint="Not reconfirmed in 14 days" />
        <Stat label="Suspended / archived" value={`${s.suspended} / ${s.archived}`} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Bars title="Live listings by LGA" rows={s.byLga} />
        <Bars title="Live listings by category" rows={s.byCategory} labelFor={(c) => CATEGORY_LABELS[c as ListingCategory] ?? c} />
        <Bars title="Live listings by annual rent" rows={s.byPrice.map((b) => ({ label: b.label, n: b.n }))} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recently submitted" />
          <CardBody>
            {s.recent.length ? (
              <ul className="divide-y divide-cream-200 text-sm">
                {s.recent.map((l) => (
                  <li key={l._id.toString()} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <Link href={`/admin/listings/${l._id}`} className="font-semibold text-ink-900 hover:underline">{l.title}</Link>
                      <span className="block text-xs text-ink-500">{l.address.neighbourhood}, {l.address.lga}, {SOURCE_LABELS[l.source?.channel ?? "landlord"]}</span>
                    </span>
                    <StatusBadge status={l.status} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-500">Nothing submitted yet.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Awaiting landlord confirmation" description="Live listings not confirmed for 10+ days. They expire at 14 days unless the landlord (or you, after calling them) confirms." />
          <CardBody>
            {s.awaitingConfirmation.length ? (
              <ul className="divide-y divide-cream-200 text-sm">
                {s.awaitingConfirmation.map((l) => (
                  <li key={l._id.toString()} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/listings/${l._id}`} className="font-semibold text-ink-900 hover:underline">{l.title}</Link>
                    <span className="text-xs text-amber-700">{confirmationAge(l.lastConfirmedAt).label}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-500">Every live listing was confirmed recently.</p>}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={`All listings (${list.total})`} />
        <CardBody className="space-y-4">
          <form method="get" className="grid gap-2 sm:grid-cols-[1fr_180px_180px_180px_auto]">
            <input name="q" defaultValue={q.q ?? ""} placeholder="Title or neighbourhood" className="h-10 rounded-xl border border-cream-300 px-3 text-sm" />
            <select name="status" aria-label="Status" defaultValue={q.status ?? ""} className="h-10 rounded-xl border border-cream-300 bg-white px-2 text-sm">
              <option value="">Any status</option>
              {["draft", "pending_review", "published", "paused", "let", "expired", "suspended", "rejected", "removed"].map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}
            </select>
            <select name="lga" aria-label="LGA" defaultValue={q.lga ?? ""} className="h-10 rounded-xl border border-cream-300 bg-white px-2 text-sm">
              <option value="">Any LGA</option>
              {LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}
            </select>
            <select name="source" aria-label="Source" defaultValue={q.source ?? ""} className="h-10 rounded-xl border border-cream-300 bg-white px-2 text-sm">
              <option value="">Any source</option>
              {Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className={buttonClass("outline")}>Filter</button>
          </form>
          {list.items.length ? (
            <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways on small screens">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs text-ink-500">
                  <tr><th className="py-2">Listing</th><th>Landlord</th><th>Rent</th><th>Status</th><th>Checks</th><th>Confirmed</th></tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {list.items.map((l) => (
                    <tr key={l._id.toString()}>
                      <td className="py-2 pr-3">
                        <Link href={`/admin/listings/${l._id}`} className="font-semibold text-ink-900 hover:underline">{l.title}</Link>
                        <span className="block text-xs text-ink-500">{l.address.neighbourhood}, {l.address.lga}, {l.imageAssetIds.length} photos, {SOURCE_LABELS[l.source?.channel ?? "landlord"]}</span>
                        {l.flags.length ? <Badge tone="amber" className="mt-1">{l.flags.length} flag{l.flags.length === 1 ? "" : "s"}</Badge> : null}
                      </td>
                      <td className="pr-3 text-xs text-ink-600">{l.landlordId?.name}<span className="block">{l.landlordId?.email}</span></td>
                      <td className="tabular pr-3">{formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")}/{l.pricing.rentPeriod}</td>
                      <td className="pr-3"><StatusBadge status={l.status} /></td>
                      <td className="pr-3 text-xs">{VERIFICATION_LABELS[l.verification as VerificationLevel]?.label ?? l.verification}</td>
                      <td className="text-xs text-ink-600">{l.lastConfirmedAt ? new Date(l.lastConfirmedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" }) : "Never"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-ink-500">No listings match.</p>}
          <Pagination page={list.page} pageSize={list.pageSize} total={list.total} hrefFor={qs} />
        </CardBody>
      </Card>
    </>
  );
}
