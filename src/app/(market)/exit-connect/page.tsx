import type { Metadata } from "next";
import Link from "next/link";
import { ExitFilters } from "@/components/exit/exit-filters";
import { ExitGrid } from "@/components/exit/exit-card";
import { AvailabilityTimeline } from "@/components/exit/timeline";
import { ActiveFilters } from "@/components/market/active-filters";
import { SearchMemory } from "@/components/market/search-memory";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { formatDate, isValidISODate } from "@/lib/dates";
import { EXIT_CATEGORY_LABELS, type ExitCategory } from "@/lib/exit-connect";
import { CATEGORY_LABELS, FACILITY_LABELS, type ListingCategory, type ListingFacility } from "@/lib/marketplace";
import { getActor } from "@/server/auth/current";
import { exitSearchQuery, searchExit } from "@/server/services/exit-listings";
import { filterOptions, flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `Upcoming vacancies in Lagos — ${APP_NAME}`,
  description: "Find homes and rooms in Lagos before they're empty. Announced by the people leaving, approved by the landlord.",
};

const TABS: { key: ExitCategory | ""; label: string }[] = [
  { key: "", label: "Everything" },
  { key: "upcoming_vacancy", label: "Upcoming vacancies" },
  { key: "direct_landlord", label: "From landlords" },
  { key: "room_replacement", label: "Rooms to take over" },
];
const naira = (v: string) => `₦${Number(v).toLocaleString("en-NG")}`;
const LABEL: Record<string, (v: string) => string | null> = {
  q: (v) => `“${v}”`,
  lga: (v) => v,
  neighbourhood: (v) => v,
  type: (v) => CATEGORY_LABELS[v as ListingCategory] ?? null,
  min: (v) => (Number(v) ? `From ${naira(v)}` : null),
  max: (v) => (Number(v) ? `Up to ${naira(v)}` : null),
  availability: (v) => (v === "now" ? "Available now" : v === "upcoming" ? "Not empty yet" : null),
  by: (v) => (isValidISODate(v) ? `Free by ${formatDate(v)}` : null),
  approved: (v) => (v === "1" ? "Verified landlord approval" : null),
  no_fee: (v) => (v === "1" ? "No agency fee" : null),
};

export default async function ExitConnectPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const raw = await searchParams;
  const { amenity, ...sp } = flattenParams(raw);
  const picked = raw.amenity == null ? [] : [raw.amenity].flat();
  const amenities = [...new Set([...(sp.amenities ?? "").split(","), ...picked, ...(amenity ? [amenity] : [])].filter(Boolean))];
  if (amenities.length) sp.amenities = amenities.join(",");
  else delete sp.amenities;

  const actor = await getActor();
  const leaving = actor ? "/tenant/exit-connect/new" : "/login?next=/tenant/exit-connect/new";
  const parsed = exitSearchQuery.safeParse(sp);
  const active = Object.entries(sp).flatMap(([k, v]) => {
    const label = LABEL[k]?.(v);
    return label ? [{ label, removeHref: `/exit-connect${toQueryString(sp, { [k]: null, page: null })}` }] : [];
  });
  for (const a of amenities) active.push({ label: FACILITY_LABELS[a as ListingFacility] ?? a, removeHref: `/exit-connect${toQueryString(sp, { amenities: amenities.filter((x) => x !== a).join(",") || null, page: null })}` });
  const landing = !active.length && !sp.category && !sp.page;
  const [opts, result, soon] = await Promise.all([
    filterOptions(actor),
    parsed.success ? searchExit(parsed.data) : null,
    landing ? searchExit(exitSearchQuery.parse({ availability: "upcoming", sort: "earliest", pageSize: 24 })) : null,
  ]);

  return (
    <main id="main">
      <section className="bg-lagoon-900 text-white">
        <div className={cn("mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-16", soon?.items.length ? "pb-14" : "pb-10 sm:pb-14")}>
          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-end">
            <h1 className="max-w-[15ch] text-5xl font-bold leading-[0.95] tracking-[-0.02em] text-white sm:text-7xl">Homes about to be free</h1>
            <div>
              <p className="text-lg text-lagoon-200">Someone living there is moving out. Plan your visit now, and move in when they leave.</p>
              <p className="mt-2 text-sm text-lagoon-200">Every listing says whether the landlord has approved it. The landlord always chooses the next tenant.</p>
              <Link href={leaving} className={buttonClass("accent", "lg", "mt-5")}>I&apos;m moving out</Link>
            </div>
          </div>
          {soon?.items.length ? <div className="mt-14"><h2 className="sr-only">Homes by the month they are free</h2><AvailabilityTimeline items={soon.items} /></div> : null}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
        <nav aria-label="Kind of listing" className="no-scrollbar -mx-4 mb-5 flex gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {TABS.map((t) => {
            const on = (sp.category ?? "") === t.key;
            return <Link key={t.key} scroll={false} href={`/exit-connect${toQueryString(sp, { category: t.key || null, page: null })}`} aria-current={on ? "page" : undefined} className={cn("shrink-0 border-b-2 pb-2 font-bold", on ? "border-ink-900 text-ink-900" : "border-transparent text-ink-600 hover:text-ink-900")}>{t.label}</Link>;
          })}
        </nav>
        <div className="-mx-4 sm:mx-0"><ExitFilters sp={sp} neighbourhoods={opts.neighbourhoods} /></div>
        <div className="mt-4"><SearchMemory href={`/exit-connect${toQueryString(sp, { page: null })}`} label={result && active.length ? [sp.category ? EXIT_CATEGORY_LABELS[sp.category as ExitCategory] : null, ...active.map((a) => a.label)].filter(Boolean).slice(0, 3).join(", ") : null} /></div>
        {!result ? <Alert tone="warning" title="Some filters weren't valid" className="mt-6">Check the values and try again.</Alert> : (
          <>
            <div className="mt-8 space-y-4 border-b border-cream-300 pb-4">
              <p className="text-ink-700" aria-live="polite"><strong className="text-ink-900">{result.total.toLocaleString("en-NG")}</strong> {result.total === 1 ? "home" : "homes"}</p>
              <ActiveFilters items={active} clearHref={`/exit-connect${toQueryString({}, { category: sp.category ?? null })}`} />
            </div>
            {result.items.length ? <div className="mt-8"><ExitGrid items={result.items} /></div> : (
              <div className="max-w-xl py-12">
                <h2 className="text-2xl font-bold text-ink-900">{active.length || sp.category ? "Nothing matches yet" : "No homes listed yet"}</h2>
                <p className="mt-2 text-ink-600">{active.length ? "Remove a filter or widen the rent range." : "Homes appear here as soon as someone announces a move."} Leaving a rented home yourself? Listing it takes about ten minutes, and your landlord has to approve it.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link href={leaving} className={buttonClass("primary")}>Announce your move</Link>
                  <Link href="/homes" className={buttonClass("outline")}>See all homes</Link>
                </div>
              </div>
            )}
            <div className="mt-10"><Pagination page={result.page} pageSize={parsed.success ? parsed.data.pageSize : 18} total={result.total} hrefFor={(p) => `/exit-connect${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} /></div>
          </>
        )}
      </div>
    </main>
  );
}
