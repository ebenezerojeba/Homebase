import type { Metadata } from "next";
import { TrueCostCalculator, type CalculatorDefaults } from "@/components/market/true-cost-calculator";
import { APP_NAME } from "@/lib/brand";
import { getActor } from "@/server/auth/current";
import { getPublicListing } from "@/server/services/listings";
import { filterOptions } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `Rent + commute true cost calculator — ${APP_NAME}`,
  description: "Work out what a home really costs each month: rent, utilities and your daily commute, with an affordability check that stays private.",
};

export default async function TrueCostCalculatorPage({ searchParams }: { searchParams: Promise<{ property_id?: string }> }) {
  const actor = await getActor();
  const { property_id } = await searchParams;
  const opts = await filterOptions(actor);
  const defaults: CalculatorDefaults = { workplaceZoneId: opts.savedWorkplaceZoneId ?? undefined };
  if (property_id && /^[a-f0-9]{24}$/i.test(property_id)) {
    const data = await getPublicListing(property_id, actor).catch(() => null);
    if (data && data.listing.pricing.rentPeriod !== "nightly") {
      const p = data.listing.pricing;
      defaults.annualRentNaira = Math.round((p.rentPeriod === "monthly" ? p.rentKobo * 12 : p.rentKobo) / 100);
      defaults.utilitiesMonthlyNaira = data.listing.utilitiesMonthlyKobo != null ? Math.round(data.listing.utilitiesMonthlyKobo / 100) : undefined;
      defaults.originZoneId = data.listing.commuteZone?.id;
      defaults.listingTitle = data.listing.title;
    }
  }
  return (
    <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">True cost calculator</h1>
        <p className="mt-2 max-w-2xl text-ink-600">A cheaper flat far from work can cost more each month than a pricier one nearby. Add rent, utilities and your commute to see the real monthly figure.</p>
      </div>
      {opts.zones.length ? (
        <TrueCostCalculator places={{ zones: opts.zones, workplaces: opts.workplaces }} defaults={defaults} />
      ) : (
        <p className="rounded-2xl border border-dashed border-cream-300 bg-white p-8 text-sm text-ink-600">Commute areas haven&apos;t been set up yet, so the calculator isn&apos;t available. Please check back soon.</p>
      )}
    </main>
  );
}
