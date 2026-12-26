import Link from "next/link";
import { AdminAction } from "@/components/admin/admin-action";
import { ApprovalBadge, EnquiryBadge, ExitStatusBadge, InspectionBadge } from "@/components/exit/labels";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { FilterBar, Pagination, Table, Tabs, Td, Th } from "@/components/ui/misc";
import { formatDate, formatDateTime } from "@/lib/dates";
import { EXIT_CATEGORY_LABELS, EXIT_LISTING_TYPES, EXIT_STATUSES, EXIT_STATUS_LABELS } from "@/lib/exit-connect";
import { nairaFromKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { adminExitActivity, adminExitQuery, adminListExit, adminPendingApprovals, exitAnalytics } from "@/server/services/exit-admin";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "ExitConnect" };

const FLAG: Record<string, string> = { payment_request: "Asks for payment", possible_duplicate: "Possible duplicate", duplicate_image: "Photos used elsewhere", approver_changed: "Named a different landlord after a refusal", approver_shares_phone: "Landlord shares tenant's phone", owner_suspended: "Owner suspended", landlord_suspended: "Landlord suspended" };
type Params = Record<string, string | undefined>;

export default async function AdminExitConnect({ searchParams }: { searchParams: Promise<Params> }) {
  const actor = await requirePageActor("admin");
  const can = (p: string) => (actor.permissions ?? []).includes(p);
  const sp = await searchParams;
  if (!can("moderation")) forbiddenUnless(actor, "analytics");
  const tabs = [...(can("moderation") ? [["listings", "Listings"], ["approvals", "Waiting for landlords"], ["activity", "Activity"]] : []), ...(can("analytics") ? [["numbers", "Numbers"]] : [])] as [string, string][];
  const tab = tabs.some(([k]) => k === sp.tab) ? sp.tab! : tabs[0]![0];
  return (
    <>
      <PageHeader title="ExitConnect" description="Upcoming vacancies and rooms listed by outgoing tenants." />
      <Tabs active={tab} items={tabs.map(([key, label]) => ({ key, label, href: `/admin/exit-connect?tab=${key}` }))} />
      {tab === "listings" ? <Listings actor={actor} sp={sp} /> : tab === "approvals" ? <Approvals actor={actor} /> : tab === "activity" ? <Activity actor={actor} /> : <Numbers actor={actor} />}
    </>
  );
}
type P = { actor: Awaited<ReturnType<typeof requirePageActor>> };

async function Listings({ actor, sp }: P & { sp: Params }) {
  const clean = Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "tab"));
  const parsed = adminExitQuery.safeParse(clean);
  const q = parsed.success ? parsed.data : adminExitQuery.parse({});
  const r = await adminListExit(actor, q);
  const href = (p: number) => `/admin/exit-connect?${new URLSearchParams({ ...(clean as Record<string, string>), tab: "listings", page: String(p) })}`;
  return (
    <>
      <FilterBar>
        <input type="hidden" name="tab" value="listings" />
        <Input name="q" aria-label="Search" placeholder="Title or area" defaultValue={q.q} className="w-52" />
        <Select name="status" aria-label="Status" defaultValue={q.status ?? ""} className="w-56"><option value="">Any status</option>{EXIT_STATUSES.map((s) => <option key={s} value={s}>{EXIT_STATUS_LABELS[s]}</option>)}</Select>
        <Select name="type" aria-label="Type" defaultValue={q.type ?? ""} className="w-48"><option value="">Any type</option>{EXIT_LISTING_TYPES.map((s) => <option key={s} value={s}>{EXIT_CATEGORY_LABELS[s]}</option>)}</Select>
        <label className="inline-flex h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="flagged" value="1" defaultChecked={q.flagged === "1"} className="size-4 accent-emerald-700" /> Flagged only</label>
        <Button type="submit" variant="outline" className="h-11">Filter</Button>
      </FilterBar>
      {r.items.length ? (
        <ul className="divide-y divide-cream-300 border-y border-cream-300">
          {r.items.map((l) => (
            <li key={l._id.toString()} className="flex flex-col gap-3 py-4 text-sm lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2"><Link href={`/exit-connect/${l._id}`} className="text-base font-bold text-ink-900 underline-offset-4 hover:underline">{l.title}</Link><ExitStatusBadge status={l.status} paused={Boolean(l.pausedAt)} />{l.approvalLevel !== "none" ? <ApprovalBadge level={l.approvalLevel} /> : null}</p>
                <p className="text-ink-600">{EXIT_CATEGORY_LABELS[l.type]} in {l.address.neighbourhood}, {l.address.lga}. {nairaFromKobo(l.annualRentKobo)} a year, free {formatDate(l.availableFrom)}</p>
                <p className="text-ink-600">Tenant: {l.ownerId ? `${l.ownerId.name} (${l.ownerId.email})` : "deleted account"}{l.checks?.tenancy ? ", tenancy confirmed" : ", tenancy not confirmed"}</p>
                <p className="text-ink-600">Landlord: {l.landlordId ? `${l.landlordId.name} (${l.landlordId.email})${l.landlordId.identityVerifiedAt ? ", ID verified" : ", ID not verified"}` : "no Homebase account yet"}</p>
                {l.flags.length ? <p className="font-semibold text-rose-700">{l.flags.map((f) => FLAG[f] ?? f).join(". ")}</p> : null}
                {l.moderation?.note ? <p className="text-ink-700">Removed: {l.moderation.note}</p> : null}
              </div>
              <div className="flex shrink-0 gap-2">
                {l.flags.length ? <AdminAction url={`/api/admin/exit-connect/${l._id}`} body={{ action: "clear_flags" }} label="Clear flags" /> : null}
                {!["occupied", "withdrawn"].includes(l.status) ? <AdminAction url={`/api/admin/exit-connect/${l._id}`} body={{ action: "remove" }} label="Remove listing" variant="danger" noteLabel="Reason, shown to the owner" noteRequired /> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No listings match" />}
      <Pagination page={r.page} pageSize={25} total={r.total} hrefFor={href} />
    </>
  );
}

async function Approvals({ actor }: P) {
  const rows = await adminPendingApprovals(actor);
  if (!rows.length) return <EmptyState title="Nobody is waiting for a landlord" />;
  return (
    <div className="px-5"><Table>
      <thead><tr><Th>Listing</Th><Th>Tenant</Th><Th>Landlord asked</Th><Th>Sent</Th><Th>Expires</Th></tr></thead>
      <tbody>{rows.map((a) => (
        <tr key={a._id.toString()}>
          <Td>{a.listingId ? <Link href={`/exit-connect/${a.listingId._id}`} className="font-semibold text-ink-900 underline-offset-4 hover:underline">{a.listingId.title}</Link> : "Removed"}{a.listingId?.flags.length ? <span className="block text-xs font-semibold text-rose-700">Flagged</span> : null}</Td>
          <Td>{a.tenantId?.name}<span className="block text-xs text-ink-600">{a.tenantId?.email}</span></Td>
          <Td>{a.landlordName}<span className="block text-xs text-ink-600">{a.landlordEmail}, {a.basis === "homebase_tenancy" ? "from their tenancy" : "by email link"}</span></Td>
          <Td>{formatDate(a.createdAt)}</Td><Td>{formatDate(a.expiresAt)}</Td>
        </tr>
      ))}</tbody>
    </Table></div>
  );
}

async function Activity({ actor }: P) {
  const a = await adminExitActivity(actor);
  const row = "flex flex-wrap items-center justify-between gap-2 py-3 text-sm";
  return (
    <div className="space-y-8">
      <p className="text-ink-700"><Link href="/admin/reports" className="font-semibold text-emerald-700 underline underline-offset-4">{a.openReports} open report{a.openReports === 1 ? "" : "s"}</Link> and <Link href="/admin/verification" className="font-semibold text-emerald-700 underline underline-offset-4">{a.openVerifications} document check{a.openVerifications === 1 ? "" : "s"}</Link> waiting on ExitConnect listings.</p>
      <div className="grid gap-10 lg:grid-cols-2">
        <section><h2 className="mb-2 text-xl font-bold text-ink-900">Latest enquiries</h2>{a.enquiries.length ? <ul className="divide-y divide-cream-300 border-y border-cream-300">{a.enquiries.map((e) => <li key={e._id.toString()} className={row}><span><strong>{e.seekerId?.name ?? "Former user"}</strong> {e.interested ? "wants" : "asked about"} {e.listingId?.title ?? "a removed listing"}<span className="block text-ink-600">{formatDateTime(e.createdAt)}</span></span><EnquiryBadge status={e.status} /></li>)}</ul> : <p className="text-ink-600">None yet.</p>}</section>
        <section><h2 className="mb-2 text-xl font-bold text-ink-900">Latest visits</h2>{a.inspections.length ? <ul className="divide-y divide-cream-300 border-y border-cream-300">{a.inspections.map((i) => <li key={i._id.toString()} className={row}><span><strong>{i.seekerId?.name ?? "Former user"}</strong> at {i.listingId?.title ?? "a removed listing"}<span className="block text-ink-600">{formatDateTime(i.startsAt)}</span></span><InspectionBadge status={i.status} /></li>)}</ul> : <p className="text-ink-600">None yet.</p>}</section>
      </div>
    </div>
  );
}

async function Numbers({ actor }: P) {
  const a = await exitAnalytics(actor);
  const facts: [string, string | number][] = [
    ["Live listings", a.live],
    ["Upcoming vacancies, live", a.upcoming],
    ["Listings approved by landlords", a.approvedEver],
    ["Enquiries", a.enquiries],
    ["People who asked to be next", a.interested],
    ["Visits requested", a.inspections],
    ["Visits completed", a.completedInspections],
    ["Average days to replace a tenant", a.averageDaysToReplace ?? "Not enough data"],
    ["Live listings with no agency fee", a.noAgencyFeePercent == null ? "Not enough data" : `${a.noAgencyFeePercent}%`],
  ];
  const table = (caption: string, first: string, rows: { label: string; n: number; avgKobo: number }[]) => (
    <section>
      <h2 className="mb-2 text-xl font-bold text-ink-900">{caption}</h2>
      {rows.length ? (
        <table className="w-full text-left text-sm"><thead><tr className="border-b border-cream-300 text-ink-600"><th scope="col" className="py-2 font-semibold">{first}</th><th scope="col" className="py-2 text-right font-semibold">Listings</th><th scope="col" className="py-2 text-right font-semibold">Average rent a year</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.label} className="border-b border-cream-300"><td className="py-2 font-semibold text-ink-900">{r.label}</td><td className="tabular py-2 text-right">{r.n}</td><td className="tabular py-2 text-right">{nairaFromKobo(r.avgKobo)}</td></tr>)}</tbody></table>
      ) : <p className="text-ink-600">Nothing live yet.</p>}
    </section>
  );
  return (
    <div className="space-y-10">
      <div className="rounded-2xl bg-lagoon-900 p-6 text-white">
        <p className="display text-6xl font-bold leading-none">{a.conversions}</p>
        <p className="mt-2 max-w-prose text-lagoon-200">home{a.conversions === 1 ? "" : "s"} went to someone who found the listing here and was chosen by the landlord. This is the main measure of success.</p>
      </div>
      <dl className="grid gap-x-10 border-t border-cream-300 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-cream-300 py-2.5"><dt className="text-ink-700">{k}</dt><dd className="tabular font-bold text-ink-900">{v}</dd></div>)}</dl>
      <div className="grid gap-10 lg:grid-cols-2">{table("Upcoming vacancies by neighbourhood", "Neighbourhood", a.byNeighbourhood)}{table("Average rent of upcoming homes", "LGA", a.averageRentByLga)}</div>
      <section><h2 className="mb-2 text-xl font-bold text-ink-900">Every listing by status</h2><dl className="grid gap-x-10 border-t border-cream-300 sm:grid-cols-2">{EXIT_STATUSES.map((s) => <div key={s} className="flex justify-between border-b border-cream-300 py-2.5"><dt className="text-ink-700">{EXIT_STATUS_LABELS[s]}</dt><dd className="tabular font-bold text-ink-900">{a.byStatus[s] ?? 0}</dd></div>)}</dl></section>
    </div>
  );
}
