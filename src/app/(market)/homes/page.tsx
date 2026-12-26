import { LayoutGrid, Map as MapIcon, Rows3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActiveFilters } from "@/components/market/active-filters";
import { ListingGrid } from "@/components/market/listing-card";
import { ListingRows } from "@/components/market/listing-rows";
import { ListingsMap } from "@/components/market/listings-map";
import { SaveSearchButton } from "@/components/market/save-search-button";
import { SearchFilters } from "@/components/market/search-filters";
import { SearchMemory } from "@/components/market/search-memory";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { CATEGORY_LABELS, FACILITY_LABELS, type ListingCategory, type ListingFacility } from "@/lib/marketplace";
import { label as pretty } from "@/lib/nigeria";
import { getActor } from "@/server/auth/current";
import { searchListings, searchQuery } from "@/server/services/listings";
import { filterOptions, flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `Homes to rent in Lagos — ${APP_NAME}`,
  description: "Search homes to rent in Lagos directly from landlords. Filter by LGA, neighbourhood, price, amenities and true monthly cost including commute.",
};

const VIEWS = [
  { key: "grid", label: "Grid", Icon: LayoutGrid },
  { key: "list", label: "List", Icon: Rows3 },
  { key: "map", label: "Map", Icon: MapIcon },
] as const;

const naira = (v: string) => `₦${Number(v).toLocaleString("en-NG")}`;
/** Plain-language label for each filter in the URL. Anything not listed is not shown as a removable filter. */
const FILTER_LABEL: Record<string, (v: string) => string | null> = {
  q: (v) => `“${v}”`,
  state: (v) => v,
  city: (v) => v,
  lga: (v) => v,
  neighbourhood: (v) => v,
  category: (v) => CATEGORY_LABELS[v as ListingCategory] ?? null,
  min_price: (v) => (Number(v) ? `From ${naira(v)}` : null),
  max_price: (v) => (Number(v) ? `Up to ${naira(v)}` : null),
  bedrooms: (v) => `${v}+ bedrooms`,
  bathrooms: (v) => `${v}+ bathrooms`,
  furnishing: (v) => pretty(v),
  accommodation: (v) => (v === "shared" ? "Shared" : "Private"),
  listing_type: (v) => (v === "direct_landlord" ? "Landlord directly" : "Authorised representative"),
  no_agency_fee: (v) => (v === "true" ? "No agency fee" : null),
  verified: (v) => (v === "true" ? "Verified" : null),
  available_now: (v) => (v === "true" ? "Available now" : null),
  student_friendly: (v) => (v === "true" ? "Student-friendly" : null),
  max_commute_minutes: (v) => `Up to ${v} min commute`,
  max_true_cost_pct: (v) => `Up to ${v}% of income`,
};

export default async function HomesPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await getActor();
  const sp = flattenParams(await searchParams);
  // The homepage search asks "when?". Homes that aren't free yet live in ExitConnect.
  if (sp.when === "upcoming") redirect(`/exit-connect${toQueryString({}, { availability: "upcoming", q: sp.q ?? null, type: sp.category ?? null, max: sp.max_price ?? null })}`);
  if (sp.when === "now") sp.available_now = "true";
  delete sp.when;
  const opts = await filterOptions(actor);
  // A saved workplace is the default commute destination when the URL doesn't name one.
  if (!sp.workplace_zone_id && opts.savedWorkplaceZoneId && (sp.sort === "true_cost" || sp.max_true_cost_pct || sp.max_commute_minutes)) {
    sp.workplace_zone_id = opts.savedWorkplaceZoneId;
  }
  const parsed = searchQuery.safeParse(sp);
  const result = parsed.success ? await searchListings(parsed.data, actor) : null;
  const page = parsed.success ? parsed.data.page : 1;
  const pageSize = parsed.success ? parsed.data.page_size : 24;
  const needsWorkplace = (sp.sort === "true_cost" || sp.max_true_cost_pct || sp.max_commute_minutes) && !sp.workplace_zone_id;
  const view = sp.view === "map" || sp.view === "list" ? sp.view : "grid";
  const here = (o: Record<string, string | null>) => `/homes${toQueryString(sp, { page: null, ...o })}`;

  const active = Object.entries(sp).flatMap(([k, v]) => {
    const text = FILTER_LABEL[k]?.(v);
    return text ? [{ label: text, removeHref: here({ [k]: null }) }] : [];
  });
  const amenities = (sp.facilities ?? "").split(",").filter(Boolean);
  for (const f of amenities) {
    const rest = amenities.filter((x) => x !== f).join(",");
    active.push({ label: FACILITY_LABELS[f as ListingFacility] ?? f, removeHref: here({ facilities: rest || null }) });
  }

  return (
    <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6">
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Homes to rent in Lagos</h1>
        <p className="mt-3 max-w-2xl text-ink-600">Listed by landlords and their authorised representatives, and confirmed in the last 14 days. Every price and charge is the landlord&apos;s own.</p>
      </div>
      <div className="-mx-4 sm:mx-0"><SearchFilters sp={sp} o={opts} /></div>
      <div className="mt-4"><SearchMemory href={here({ view: null })} label={result && active.length ? active.slice(0, 3).map((a) => a.label).join(", ") : null} /></div>
      {!parsed.success ? <Alert className="mt-4" tone="warning" title="Some filters weren't valid">Check the values and try again.</Alert> : null}
      {needsWorkplace ? <Alert className="mt-4" tone="info" title="Choose your workplace">Pick a workplace under “More filters” to sort or filter by true monthly cost.</Alert> : null}
      {result ? (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-cream-300 pb-4">
            <p className="text-ink-700" aria-live="polite">
              <strong className="text-ink-900">{result.total.toLocaleString("en-NG")}</strong> {result.total === 1 ? "home" : "homes"}
              {result.institution ? <> near {result.institution.name} (approximate distance)</> : null}
              {result.workplace ? <>, with true cost to <strong className="text-ink-900">{result.workplace.name}</strong></> : null}
              {result.incomeApplied ? <>, within your affordability limit</> : null}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {actor ? <SaveSearchButton query={sp} /> : null}
              <div className="flex rounded-xl border border-cream-300 bg-white p-1 text-sm font-semibold" role="group" aria-label="View">
                {VIEWS.map(({ key, label, Icon }) => (
                  <Link key={key} scroll={false} href={here({ view: key === "grid" ? null : key })} aria-current={view === key ? "page" : undefined} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-ink-600 hover:text-ink-900 aria-[current=page]:bg-ink-900 aria-[current=page]:text-white">
                    <Icon className="size-4" aria-hidden /> {label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
          {active.length ? <div className="mt-4"><ActiveFilters items={active} clearHref="/homes" /></div> : null}
          {result.workplace && sp.sort === "true_cost" ? (
            <p className="mt-4 text-sm text-ink-600">Homes without fare data for this route are left out rather than guessed. Estimates use 22 working days a month. <Link href="/tools/true-cost-calculator" className="font-semibold text-emerald-700 hover:underline">How we calculate</Link></p>
          ) : null}
          <div className="mt-8">
            {result.items.length ? (
              view === "map" ? (
                <div className="space-y-10">
                  <ListingsMap items={result.items} />
                  <ListingGrid items={result.items} canSave={Boolean(actor)} />
                </div>
              ) : view === "list" ? (
                <ListingRows items={result.items} canSave={Boolean(actor)} />
              ) : (
                <ListingGrid items={result.items} canSave={Boolean(actor)} morph />
              )
            ) : (
              <div className="max-w-xl py-8">
                <h2 className="text-2xl font-bold text-ink-900">No homes match these filters</h2>
                <p className="mt-2 text-ink-600">Widen the price range or remove a filter{actor ? ", or save this search to get an alert when one is listed" : ""}. Some homes are announced before they&apos;re empty, so upcoming vacancies are worth a look too.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link href={`/exit-connect${toQueryString({}, { availability: "upcoming", lga: sp.lga ?? null, type: sp.category ?? null })}`} className={buttonClass("primary")}>See upcoming vacancies</Link>
                  <Link href="/list" className={buttonClass("outline")}>List your property free</Link>
                </div>
              </div>
            )}
          </div>
          <div className="mt-10"><Pagination page={page} pageSize={pageSize} total={result.total} hrefFor={(p) => `/homes${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} /></div>
        </>
      ) : null}
    </main>
  );
}
