import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingGrid } from "@/components/market/listing-card";
import { ListingsMap } from "@/components/market/listings-map";
import { SaveSearchButton } from "@/components/market/save-search-button";
import { SearchFilters } from "@/components/market/search-filters";
import { Alert } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { demoCards } from "@/lib/demo-mode";
import { getActor } from "@/server/auth/current";
import { searchListings, searchQuery } from "@/server/services/listings";
import { filterOptions, flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `Homes to rent in Lagos — ${APP_NAME}`,
  description: "Search homes to rent in Lagos directly from landlords. Filter by LGA, neighbourhood, price, amenities and true monthly cost including commute.",
};

export default async function HomesPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await getActor();
  const sp = flattenParams(await searchParams);
  const opts = await filterOptions(actor);
  // A saved workplace is the default commute destination when the URL doesn't name one.
  if (!sp.workplace_zone_id && opts.savedWorkplaceZoneId && (sp.sort === "true_cost" || sp.max_true_cost_pct || sp.max_commute_minutes)) {
    sp.workplace_zone_id = opts.savedWorkplaceZoneId;
  }
  const parsed = searchQuery.safeParse(sp);
  const result = parsed.success ? await searchListings(parsed.data, actor) : null;
  const page = parsed.success ? parsed.data.page : 1;
  const pageSize = parsed.success ? parsed.data.page_size : 24;
  const demo = page === 1 ? demoCards(sp) : [];
  const needsWorkplace = (sp.sort === "true_cost" || sp.max_true_cost_pct || sp.max_commute_minutes) && !sp.workplace_zone_id;

  return (
    <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink-900">Homes to rent in Lagos</h1>
          <p className="text-sm text-ink-600">Listed by landlords and their authorised representatives. Every price and charge is the landlord&apos;s own, confirmed in the last 14 days.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl border border-cream-300 bg-white p-1 text-sm font-semibold" role="group" aria-label="View">
            <Link href={`/homes${toQueryString(sp, { view: null, page: null })}`} aria-current={sp.view !== "map" ? "page" : undefined} className="rounded-lg px-3 py-1.5 text-ink-600 aria-[current=page]:bg-ink-900 aria-[current=page]:text-white">List</Link>
            <Link href={`/homes${toQueryString(sp, { view: "map", page: null })}`} aria-current={sp.view === "map" ? "page" : undefined} className="rounded-lg px-3 py-1.5 text-ink-600 aria-[current=page]:bg-ink-900 aria-[current=page]:text-white">Map</Link>
          </div>
          {actor && result ? <SaveSearchButton query={sp} /> : null}
        </div>
      </div>
      <SearchFilters sp={sp} o={opts} />
      {!parsed.success ? <Alert tone="warning" title="Some filters weren't valid">Check the values and try again.</Alert> : null}
      {needsWorkplace ? <Alert tone="info" title="Choose your workplace">Pick a workplace under “More filters” to sort or filter by true monthly cost.</Alert> : null}
      {result ? (
        <>
          <p className="text-sm text-ink-600" aria-live="polite">
            <strong className="text-ink-900">{result.total.toLocaleString("en-NG")}</strong> {result.total === 1 ? "home" : "homes"}
            {result.institution ? <> near {result.institution.name} (approximate distance)</> : null}
            {result.workplace ? <> · true cost to <strong className="text-ink-900">{result.workplace.name}</strong></> : null}
            {result.incomeApplied ? <> · within your affordability limit</> : null}
          </p>
          {result.workplace && sp.sort === "true_cost" ? (
            <p className="text-xs text-ink-500">Homes without fare data for this route are left out of true-cost results rather than guessed. Estimates use 22 working days a month. <Link href="/tools/true-cost-calculator" className="font-semibold text-emerald-700 hover:underline">How we calculate</Link></p>
          ) : null}
          {sp.view === "map" && demo.length ? <ListingsMap items={[...result.items, ...demo]} /> : null}
          {result.items.length ? (
            sp.view === "map" && !demo.length ? (
              <div className="space-y-6">
                <ListingsMap items={result.items} />
                <ListingGrid items={result.items} canSave={Boolean(actor)} />
              </div>
            ) : (
              <ListingGrid items={result.items} canSave={Boolean(actor)} />
            )
          ) : demo.length ? null : (
            <div className="rounded-2xl border border-dashed border-cream-300 bg-white p-10 text-center">
              <SearchX className="mx-auto size-8 text-ink-400" aria-hidden />
              <p className="mt-2 font-bold text-ink-900">No homes match these filters</p>
              <p className="mt-1 text-sm text-ink-600">Try widening the price range or removing a filter{actor ? ", or save this search to get an alert when one is listed" : ""}.</p>
              <p className="mt-3 text-sm text-ink-600">Own a property here? <Link href="/list" className="font-semibold text-emerald-700 hover:underline">List it free</Link>. Renters pay no agency fee.</p>
            </div>
          )}
          {demo.length ? (
            <section aria-labelledby="demo-homes" className="space-y-3 rounded-3xl border-2 border-dashed border-amber-400 bg-amber-50/60 p-4 sm:p-6">
              <div>
                <h2 id="demo-homes" className="text-xl font-extrabold text-ink-900">Example homes <span className="rounded-full bg-amber-400 px-2 py-0.5 align-middle text-xs font-extrabold uppercase">Demo</span></h2>
                <p className="text-sm text-ink-700">{demo.length} fictional example{demo.length === 1 ? "" : "s"} showing how listings work. They aren&apos;t available to rent.</p>
              </div>
              <ListingGrid items={demo} />
            </section>
          ) : null}
          <Pagination page={page} pageSize={pageSize} total={result.total} hrefFor={(p) => `/homes${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} />
        </>
      ) : null}
    </main>
  );
}
