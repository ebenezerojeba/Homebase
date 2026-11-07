import { ListingGrid } from "@/components/market/listing-card";
import { ListingsMap } from "@/components/market/listings-map";
import { DEMO_LISTINGS } from "@/lib/demo-data";

export default function DemoHome() {
  const cards = DEMO_LISTINGS.map((d) => d.card);
  const sections = [
    { title: "Featured homes", items: cards.filter((c) => c.featured) },
    { title: "Verified by Homebase", items: cards.filter((c) => c.verification === "property_verified") },
    { title: "Most affordable", items: [...cards].filter((c) => c.category !== "commercial").sort((a, b) => a.annualRentKobo - b.annualRentKobo).slice(0, 3) },
    { title: "Student and shared", items: cards.filter((c) => c.accommodation === "shared") },
  ];
  return (
    <main id="main" className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6">
      <header className="rounded-3xl bg-ink-900 p-8 text-white">
        <p className="inline-block rounded-full bg-amber-400 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-ink-900">Demo</p>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">How Homebase works when Lagos is fully listed</h1>
        <p className="mt-3 max-w-2xl text-ink-300">A walkthrough with fictional records: verified checks, every charge itemised, total move-in cost and an area map. Images are illustrations, not photographs. Switch to live data at the top to see genuine listings.</p>
      </header>
      {sections.map((s) => (
        <section key={s.title} className="space-y-4">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">{s.title} <span className="align-middle text-sm font-bold text-amber-700">DEMO</span></h2>
          <ListingGrid items={s.items} hrefBase="/demo/homes" demo />
        </section>
      ))}
      <section className="space-y-4">
        <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Map view <span className="align-middle text-sm font-bold text-amber-700">DEMO</span></h2>
        <ListingsMap items={cards} hrefBase="/demo/homes" />
      </section>
    </main>
  );
}
