import { GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingGrid } from "@/components/market/listing-card";
import { SearchFilters } from "@/components/market/search-filters";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { getActor } from "@/server/auth/current";
import { searchListings, searchQuery } from "@/server/services/listings";
import { filterOptions, flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `Student housing near campus — ${APP_NAME}`,
  description: "Find self-contains, rooms and shared flats near Nigerian universities and polytechnics, rented directly from landlords.",
};

export default async function StudentPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await getActor();
  const sp = flattenParams(await searchParams);
  const opts = await filterOptions(actor);
  const parsed = sp.institution ? searchQuery.safeParse(sp) : null;
  const result = parsed?.success ? await searchListings(parsed.data, actor) : null;
  const chosen = opts.institutions.find((i) => i.slug === sp.institution);

  return (
    <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Student housing</h1>
        <p className="mt-2 text-ink-600">Pick your campus to see homes nearby. Distances are approximate, measured in a straight line from the main campus.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="list" aria-label="Institutions">
        {opts.institutions.map((i) => (
          <Link
            role="listitem"
            key={i.slug}
            href={`/student?institution=${i.slug}`}
            aria-current={sp.institution === i.slug ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold", sp.institution === i.slug ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-cream-300 bg-white text-ink-800 hover:border-emerald-600")}
          >
            <GraduationCap className="size-4" aria-hidden /> {i.shortName} <span className="font-normal text-ink-500">· {i.city}</span>
          </Link>
        ))}
        {!opts.institutions.length ? <p className="text-sm text-ink-600">Institutions haven&apos;t been added yet.</p> : null}
      </div>
      {sp.institution ? (
        <>
          <SearchFilters sp={sp} o={{ ...opts, action: "/student", hidden: { institution: sp.institution } }} />
          {result ? (
            <>
              <p className="text-sm text-ink-600"><strong className="text-ink-900">{result.total}</strong> {result.total === 1 ? "home" : "homes"} near {chosen?.name ?? "this campus"}</p>
              {result.items.length ? (
                <ListingGrid items={result.items} canSave={Boolean(actor)} />
              ) : (
                <div className="rounded-2xl border border-dashed border-cream-300 bg-white p-10 text-center">
                  <p className="font-bold text-ink-900">No homes listed near {chosen?.shortName ?? "this campus"} yet</p>
                  <p className="mt-1 text-sm text-ink-600">Try a wider distance, or <Link href="/roommates" className="font-semibold text-emerald-700 hover:underline">find a roommate</Link> to share with.</p>
                </div>
              )}
              <Pagination page={parsed!.success ? parsed!.data.page : 1} pageSize={24} total={result.total} hrefFor={(p) => `/student${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} />
            </>
          ) : (
            <p className="text-sm text-rose-700">Some filters weren&apos;t valid. Check the values and try again.</p>
          )}
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["Budget-friendly options", "Self-contains, single rooms and shared flats — filter by yearly rent."],
            ["Share and save", "Match with other students on budget, campus and lifestyle in Find a Roommate."],
            ["Inspect before you pay", "Book an inspection in the app. Never pay a deposit for a place you haven't seen."],
          ].map(([t, b]) => (
            <div key={t} className="rounded-2xl border border-cream-300 bg-white p-5">
              <p className="font-bold text-ink-900">{t}</p>
              <p className="mt-1 text-sm text-ink-600">{b}</p>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
