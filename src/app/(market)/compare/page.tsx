import type { Metadata } from "next";
import Link from "next/link";
import { VerificationPill } from "@/components/market/listing-card";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { CATEGORY_LABELS, FACILITY_LABELS, VERIFICATION_LABELS, type ListingCategory, type ListingFacility, type VerificationLevel } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { label } from "@/lib/nigeria";
import { getActor } from "@/server/auth/current";
import { compareListings, listSaved } from "@/server/services/listings";

export const metadata: Metadata = { title: `Compare homes — ${APP_NAME}` };

const k = (kobo: number) => formatKobo(kobo).replace(/\.00$/, "");

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  const actor = await getActor();
  const raw = (await searchParams).ids;
  const ids = (Array.isArray(raw) ? raw : (raw ?? "").split(",")).flatMap((s) => s.split(",")).filter(Boolean).slice(0, 4);
  const [rows, saved] = await Promise.all([ids.length ? compareListings(ids) : [], actor ? listSaved(actor) : []]);
  const facilities = [...new Set(rows.flatMap((r) => r.card.facilities))];

  return (
    <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Compare homes</h1>
        <p className="mt-2 text-ink-600">Put up to four homes side by side: rent, move-in cost, running costs and facilities.</p>
      </div>

      {saved.length ? (
        <form method="get" className="rounded-2xl border border-cream-300 bg-white p-4">
          <p className="mb-2 text-sm font-semibold text-ink-800">Choose from your saved homes</p>
          <div className="flex flex-wrap gap-2">
            {saved.slice(0, 20).map((s) => (
              <label key={s.id} className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-cream-300 px-3 py-1.5 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
                <input type="checkbox" name="ids" value={s.id} defaultChecked={ids.includes(s.id)} className="accent-emerald-700" />
                <span className="max-w-56 truncate">{s.title}</span>
              </label>
            ))}
          </div>
          <Button type="submit" size="sm" className="mt-3">Compare selected</Button>
        </form>
      ) : !actor ? (
        <p className="text-sm text-ink-600"><Link href="/login?next=/compare" className="font-semibold text-emerald-700 hover:underline">Sign in</Link> to compare homes you&apos;ve saved.</p>
      ) : null}

      {rows.length ? (
        <div className="overflow-x-auto rounded-2xl border border-cream-300 bg-white">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="align-top">
                <th scope="col" className="w-44 p-4 text-left text-xs font-semibold uppercase tracking-wide text-ink-500"><span className="sr-only">Detail</span></th>
                {rows.map((r) => (
                  <th key={r.card.id} scope="col" className="p-4 text-left">
                    <Link href={`/homes/${r.card.id}`} className="block space-y-2">
                      {r.card.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.card.imageUrl} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" />
                      ) : <div className="aspect-[4/3] rounded-xl bg-cream-200" />}
                      <span className="line-clamp-2 font-bold text-ink-900 hover:text-emerald-700">{r.card.title}</span>
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-200">
              <Row label="Location" cells={rows.map((r) => `${r.card.location.neighbourhood}, ${r.card.location.city}`)} />
              <Row label="Type" cells={rows.map((r) => CATEGORY_LABELS[r.card.category as ListingCategory] ?? r.card.category)} />
              <Row label="Rent per year" cells={rows.map((r) => (r.card.annualRentKobo ? k(r.card.annualRentKobo) : "Short-let"))} strong />
              <Row label="Rent per month" cells={rows.map((r) => (r.card.annualRentKobo ? k(Math.round(r.card.annualRentKobo / 12)) : "—"))} />
              <Row label="Total to move in" cells={rows.map((r) => k(r.breakdown.totalKobo))} strong />
              <Row label="Service charge / yr" cells={rows.map((r) => (r.serviceChargeAnnualKobo ? k(r.serviceChargeAnnualKobo) : "None stated"))} />
              <Row label="Utilities / month" cells={rows.map((r) => (r.utilitiesMonthlyKobo != null ? k(r.utilitiesMonthlyKobo) : "Not stated"))} />
              <Row label="Agency fee" cells={rows.map((r) => (r.card.noAgencyFee ? "None" : "See listing"))} />
              <Row label="Bedrooms / baths / toilets" cells={rows.map((r) => `${r.card.bedrooms} / ${r.card.bathrooms} / ${r.card.toilets ?? "not stated"}`)} />
              <Row label="Price" cells={rows.map((r) => (r.card.negotiable ? "Negotiable" : "Fixed"))} />
              <Row label="Last confirmed" cells={rows.map((r) => (r.card.lastConfirmedAt ? new Date(r.card.lastConfirmedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" }) : "Not confirmed"))} />
              <Row label="Furnishing" cells={rows.map((r) => label(r.card.furnishing))} />
              <tr>
                <th scope="row" className="p-4 text-left font-semibold text-ink-600">Verification</th>
                {rows.map((r) => <td key={r.card.id} className="p-4">{["documents_reviewed", "inspected", "property_verified"].includes(r.card.verification) ? <VerificationPill level={r.card.verification} className="bg-emerald-50" /> : <span className="text-ink-500">{VERIFICATION_LABELS[r.card.verification as VerificationLevel]?.label ?? "Not yet checked"}</span>}</td>)}
              </tr>
              {facilities.map((f) => (
                <Row key={f} label={FACILITY_LABELS[f as ListingFacility] ?? f} cells={rows.map((r) => (r.card.facilities.includes(f) ? "✓" : "—"))} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-cream-300 bg-white p-8 text-center text-sm text-ink-600">Pick homes to compare{saved.length ? " above" : " — save homes while you search, then come back here"}.</p>
      )}
      {rows.length ? <p className="text-xs text-ink-500">Want commute included? Open any home to see its true monthly cost to your workplace.</p> : null}
    </main>
  );
}

function Row({ label: l, cells, strong }: { label: string; cells: string[]; strong?: boolean }) {
  return (
    <tr>
      <th scope="row" className="p-4 text-left font-semibold text-ink-600">{l}</th>
      {cells.map((c, i) => <td key={i} className={strong ? "tabular p-4 font-bold text-ink-900" : "tabular p-4 text-ink-800"}>{c}</td>)}
    </tr>
  );
}
