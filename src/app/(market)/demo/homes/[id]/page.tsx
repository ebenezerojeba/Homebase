import { BadgeCheck, CircleDashed } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingGrid } from "@/components/market/listing-card";
import { PhotoGallery } from "@/components/market/photo-gallery";
import { DEMO_LISTINGS, demoListing } from "@/lib/demo-data";
import { CATEGORY_LABELS, CHECK_LABELS, FACILITY_LABELS, VERIFICATION_LABELS, type ListingCategory, type ListingFacility, type VerificationLevel } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { moveInBreakdown } from "@/lib/pricing";

export function generateStaticParams() {
  return DEMO_LISTINGS.map((d) => ({ id: d.card.id }));
}

export default async function DemoListingPage({ params }: { params: Promise<{ id: string }> }) {
  const d = demoListing((await params).id);
  if (!d) notFound();
  const c = d.card;
  const b = moveInBreakdown(d.pricing);
  const v = VERIFICATION_LABELS[c.verification as VerificationLevel];
  const others = DEMO_LISTINGS.filter((x) => x.card.id !== c.id && x.card.location.lga === c.location.lga).slice(0, 3).map((x) => x.card);
  return (
    <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Link href="/demo" className="mb-4 inline-block text-sm font-semibold text-ink-500 hover:text-ink-900">← Demo homes</Link>
      <PhotoGallery images={d.images} title={c.title} demo />
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div>
            <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-extrabold uppercase text-ink-900">Demo · fictional</span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink-900">{c.title}</h1>
            <p className="text-ink-600">{c.location.neighbourhood}, {c.location.lga} LGA, Lagos · {CATEGORY_LABELS[c.category as ListingCategory]}</p>
          </div>
          <p className="text-ink-700">{d.description}</p>
          <dl className="grid gap-x-6 rounded-2xl border border-cream-300 bg-white p-4 text-sm sm:grid-cols-2">
            {[["Bedrooms", c.bedrooms], ["Bathrooms", c.bathrooms], ["Toilets", c.toilets], ["Furnishing", c.furnishing.replace("_", "-")], ["Private or shared", c.accommodation]].map(([k, val]) => (
              <div key={String(k)} className="flex justify-between border-b border-cream-200 py-2"><dt className="text-ink-600">{k}</dt><dd className="font-semibold capitalize text-ink-900">{String(val)}</dd></div>
            ))}
          </dl>
          <ul className="flex flex-wrap gap-2 text-sm">{c.facilities.map((f) => <li key={f} className="rounded-xl bg-white px-3 py-2 ring-1 ring-cream-300">{FACILITY_LABELS[f as ListingFacility]}</li>)}</ul>
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
            <p className="text-xs font-extrabold uppercase text-amber-700">Demo price</p>
            <p className="tabular text-3xl font-extrabold text-ink-900">{formatKobo(c.rentKobo).replace(/\.00$/, "")}</p>
            <p className="text-sm text-ink-600">{c.rentPeriod === "annual" ? "per year" : "per month"}{c.negotiable ? " · negotiable" : ""}</p>
            <dl className="mt-4 divide-y divide-cream-200 text-sm">
              {b.lines.map((l) => <div key={l.label} className="flex justify-between py-2"><dt className="text-ink-700">{l.label}</dt><dd className="tabular font-semibold">{formatKobo(l.amountKobo)}</dd></div>)}
              <div className="flex justify-between pt-3"><dt className="font-bold">Total upfront cost</dt><dd className="tabular text-lg font-extrabold">{formatKobo(b.totalKobo)}</dd></div>
            </dl>
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Enquiries and inspections are disabled in demo mode.</p>
          </div>
          <div className="rounded-2xl border border-cream-300 bg-white p-5 text-sm shadow-card">
            <p className="font-bold text-ink-900">{v.label} <span className="text-xs text-amber-700">(demo)</span></p>
            <ul className="mt-3 space-y-2">
              {d.checks.map((ch) => (
                <li key={ch.check} className="flex gap-2">
                  {ch.done ? <BadgeCheck className="size-4 text-emerald-700" aria-hidden /> : <CircleDashed className="size-4 text-ink-300" aria-hidden />}
                  <span>{CHECK_LABELS[ch.check].title}: {ch.done ? "checked" : "not checked"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-500">Listed by: {d.landlordLabel}</p>
          </div>
        </aside>
      </div>
      {others.length ? (
        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-extrabold text-ink-900">Similar demo homes</h2>
          <ListingGrid items={others} hrefBase="/demo/homes" demo />
        </section>
      ) : null}
    </main>
  );
}
