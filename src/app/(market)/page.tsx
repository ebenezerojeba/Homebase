import type { Metadata } from "next";
import Link from "next/link";
import { AvailabilityTimeline } from "@/components/exit/timeline";
import { VacancyTag } from "@/components/exit/labels";
import { FlatmateFit } from "@/components/home/flatmate-fit";
import { Handover } from "@/components/home/handover";
import { HeroScene } from "@/components/home/hero-scene";
import { HeroSearch } from "@/components/home/hero-search";
import { LagosBlock } from "@/components/home/lagos-block";
import { TakeOutMiddle } from "@/components/home/take-out-middle";
import { ListingCard, ListingGrid } from "@/components/market/listing-card";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { CATEGORY_LABELS, type ListingCategory } from "@/lib/marketplace";
import { nairaFromKobo } from "@/lib/money";
import { getActor } from "@/server/auth/current";
import { exitSearchQuery, searchExit } from "@/server/services/exit-listings";
import { homepageSections, type ListingCard as Item } from "@/server/services/listings";
import { filterOptions } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `${APP_NAME}: rent directly from landlords in Lagos`,
  description: "Discover apartments, connect directly with landlords and find upcoming vacancies across Lagos. Every charge is shown before you enquire.",
};

const wrap = "mx-auto max-w-7xl px-4 sm:px-6";
const h2 = "text-3xl font-bold leading-[1.05] tracking-[-0.015em] text-ink-900 sm:text-[2.75rem]";
const more = "shrink-0 font-semibold text-emerald-700 underline decoration-emerald-700/30 underline-offset-4 hover:decoration-emerald-700";

const JOURNEYS = [
  { who: "You're looking", steps: ["Search by area, budget and the date you need to move.", "Read every charge, then message the landlord inside Homebase.", "Visit in person. Agree and pay only after you've met the landlord."], href: "/homes", cta: "Find a home" },
  { who: "You're a landlord", steps: ["List free with real photos and every fee declared.", "Answer enquiries, book inspections and compare applications.", "Keep rent, receipts and repairs on one record with your tenant."], href: "/list", cta: "List your property" },
  { who: "You're moving out", steps: ["Announce your home up to a year before you leave.", "Homebase asks your landlord to approve the listing.", "Show people round. Your landlord picks who comes next."], href: "/tenant/exit-connect/new", cta: "Announce your move" },
];

const LABELS_MEAN: { term: string; yes: string; no: string }[] = [
  { term: "Landlord approved", yes: "The landlord agreed to this listing.", no: "that the landlord owns the property." },
  { term: "Landlord ID verified", yes: "We checked the landlord's identity document.", no: "that we visited the home." },
  { term: "Ownership checked", yes: "We reviewed the ownership documents.", no: "that the home is still free today." },
  { term: "Inspected by Homebase", yes: "Someone from our team has seen the property.", no: "that you can skip your own visit." },
];

export default async function Home() {
  const actor = await getActor();
  const [s, opts, soon] = await Promise.all([homepageSections(actor), filterOptions(actor), searchExit(exitSearchQuery.parse({ availability: "upcoming", sort: "earliest", pageSize: 24 }))]);
  const canSave = Boolean(actor);
  const lead = s.featured[0] ?? s.verified[0] ?? s.recent[0];
  const beside = [...s.featured, ...s.recent].filter((x, i, all) => x.id !== lead?.id && all.findIndex((y) => y.id === x.id) === i).slice(0, 4);
  const used = new Set([lead?.id, ...beside.map((b) => b.id)]);
  const direct = s.recent.filter((x) => !used.has(x.id));
  const next = soon.items[0];

  return (
    <main id="main">
      <section className="overflow-hidden bg-lagoon-100">
        <HeroScene className={`${wrap} grid lg:min-h-[min(46rem,calc(100dvh-4rem))] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]`}>
          <div className="relative z-10 flex flex-col justify-center pb-8 pt-10 sm:pt-14 lg:py-16">
            <h1 className="max-w-[11ch] text-[clamp(2.9rem,7.4vw,6rem)] font-extrabold leading-[0.93] tracking-[-0.025em] text-ink-900">Your next home is closer than you think.</h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-700">Discover apartments, connect directly with landlords and find upcoming vacancies across Lagos.</p>
            <div className="mt-8 max-w-xl"><HeroSearch neighbourhoods={opts.neighbourhoods} /></div>
          </div>
          <div className="relative -mx-4 h-[320px] sm:h-[420px] lg:mx-0 lg:h-auto">
            <LagosBlock className="absolute bottom-0 left-1/2 h-full max-h-[46rem] w-auto max-w-none -translate-x-1/2 lg:left-0 lg:translate-x-0" preserveAspectRatio="xMidYMax meet" />
            {next ? (
              <Link href={next.href} className="lb-tag absolute right-4 top-6 z-10 max-w-[15rem] rounded-xl bg-white p-3 shadow-pop lg:right-0 lg:top-14">
                <VacancyTag availableFrom={next.availableFrom} />
                <span className="mt-2 block font-bold leading-snug text-ink-900">{CATEGORY_LABELS[next.homeType as ListingCategory] ?? "Home"} in {next.neighbourhood}</span>
                <span className="tabular block text-sm text-ink-600">{nairaFromKobo(next.annualRentKobo)} a year</span>
              </Link>
            ) : null}
          </div>
        </HeroScene>
      </section>

      {s.areas.length ? (
        <section className="border-b border-cream-300 bg-white" aria-labelledby="areas">
          <div className={`${wrap} grid gap-6 py-12 lg:grid-cols-[14rem_1fr]`}>
            <h2 id="areas" className="text-xl font-bold text-ink-900">Where homes are listed now</h2>
            <ul className="flex flex-wrap gap-x-8 gap-y-2">
              {s.areas.map((a) => (
                <li key={`${a.lga}-${a.neighbourhood}`}>
                  <Link href={`/homes?lga=${encodeURIComponent(a.lga)}&neighbourhood=${encodeURIComponent(a.neighbourhood)}`} className="group inline-flex items-start gap-1.5">
                    <span className="display text-3xl font-bold tracking-[-0.015em] text-ink-900 decoration-emerald-600 decoration-2 underline-offset-[6px] group-hover:underline sm:text-4xl">{a.neighbourhood}</span>
                    <span className="tabular pt-1 text-sm font-semibold text-ink-500">{a.count}<span className="sr-only"> home{a.count === 1 ? "" : "s"}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {lead ? (
        <section className={`${wrap} py-16 sm:py-20`} aria-labelledby="featured">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 id="featured" className={h2}>{s.featured.length ? "Featured homes" : "Just listed"}</h2>
            <Link href="/homes" className={more}>See all {s.total.toLocaleString("en-NG")} homes</Link>
          </div>
          <div className={beside.length ? "grid gap-10 lg:grid-cols-[1.55fr_1fr]" : "max-w-3xl"}>
            <div className="[&_h3]:text-xl"><ListingCard item={lead} canSave={canSave} /></div>
            {beside.length ? <ul className="divide-y divide-cream-300 border-y border-cream-300">{beside.map((i) => <li key={i.id}><HomeRow item={i} /></li>)}</ul> : null}
          </div>
        </section>
      ) : null}

      {s.total === 0 ? (
        <section className={`${wrap} py-16 sm:py-20`}>
          <div className="max-w-2xl">
            <h2 className={h2}>We&apos;re adding Lagos homes now</h2>
            <p className="mt-4 text-lg text-ink-700">{APP_NAME} shows only homes listed by their landlords, their representatives or the people living there, with real photos and confirmed prices. This page fills up as they join.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/list" className={buttonClass("primary", "lg")}>List your property free</Link>
              <Link href={actor ? "/homes" : "/register?role=tenant"} className={buttonClass("outline", "lg")}>{actor ? "Save a search for alerts" : "Get alerts when homes are listed"}</Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className="border-y border-cream-300 bg-white" aria-labelledby="middle">
        <div className={`${wrap} py-16 sm:py-24`}><TakeOutMiddle /></div>
      </section>

      <section className="bg-lagoon-900 text-white" aria-labelledby="upcoming">
        <div className={`${wrap} pt-16 sm:pt-24`}>
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
            <h2 id="upcoming" className="max-w-[16ch] text-4xl font-bold leading-[0.98] tracking-[-0.02em] text-white sm:text-6xl">See homes before they&apos;re empty</h2>
            <div>
              <p className="text-lagoon-200">People who are moving out announce their home early. Their landlord approves the listing and chooses who comes next, so you can plan instead of rushing.</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/exit-connect?availability=upcoming" className={buttonClass("accent", "lg")}>Browse upcoming vacancies</Link>
                <Link href={actor ? "/tenant/exit-connect/new" : "/login?next=/tenant/exit-connect/new"} className={buttonClass("outline", "lg", "border-white/30 bg-transparent text-white hover:border-white hover:bg-white/10")}>I&apos;m moving out</Link>
              </div>
            </div>
          </div>
        </div>
        <Handover />
        <div className={`${wrap} pb-16 pt-6 sm:pb-24`}>
          {soon.items.length ? <AvailabilityTimeline items={soon.items} /> : <p className="border-t-2 border-danfo-500 pt-5 text-lagoon-200">No upcoming vacancies are listed yet. If you&apos;re leaving a rented home in Lagos, yours could be the first.</p>}
        </div>
      </section>

      {direct.length ? (
        <section className="py-16 sm:py-20" aria-labelledby="direct">
          <div className={`${wrap} mb-8 flex flex-wrap items-end justify-between gap-4`}>
            <div>
              <h2 id="direct" className={h2}>Straight from landlords</h2>
              <p className="mt-2 text-ink-600">Listed by owners and the people they&apos;ve authorised. You talk to them, not to an agent.</p>
            </div>
            <Link href="/homes?listing_type=direct_landlord" className={more}>All direct listings</Link>
          </div>
          <ul className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-5 overflow-x-auto px-4 pb-2 sm:scroll-px-6 sm:px-6 xl:scroll-px-[calc((100vw-80rem)/2+1.5rem)] xl:px-[calc((100vw-80rem)/2+1.5rem)]" tabIndex={0} aria-label="Homes from landlords, scrolls sideways">
            {direct.map((i) => <li key={i.id} className="w-[78vw] max-w-[22rem] shrink-0 snap-start"><ListingCard item={i} canSave={canSave} /></li>)}
          </ul>
        </section>
      ) : null}

      {s.affordable.length > 3 ? (
        <section className={`${wrap} pb-16 sm:pb-20`} aria-labelledby="affordable">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 id="affordable" className={h2}>Lowest rent first</h2>
            <Link href="/homes?sort=price_asc" className={more}>Sort all homes by rent</Link>
          </div>
          <ListingGrid items={s.affordable.slice(0, 3)} canSave={canSave} />
        </section>
      ) : null}

      <section className="border-y border-cream-300 bg-white" aria-labelledby="share">
        <div className={`${wrap} py-16 sm:py-20`}>
          <h2 id="share" className={`${h2} max-w-[20ch]`}>Split a flat with someone who lives the way you do</h2>
          <p className="mb-10 mt-4 max-w-prose text-lg text-ink-700">Change your habits and see how you&apos;d get on. We never match on tribe or religion, and landlords can&apos;t see your profile.</p>
          <FlatmateFit />
          <div className="mt-10">
            <div className="flex flex-wrap gap-3">
              <Link href="/roommates" className={buttonClass("primary", "lg")}>Find a roommate</Link>
              <Link href="/exit-connect?category=room_replacement" className={buttonClass("outline", "lg")}>Take over a room</Link>
            </div>
            {opts.institutions.length ? (
              <p className="mt-8 max-w-prose border-t border-cream-300 pt-5 text-ink-600">
                Studying? See housing near{" "}
                {opts.institutions.slice(0, 6).map((i, n, all) => (
                  <span key={i.slug}><Link href={`/student?institution=${i.slug}`} className="font-semibold text-ink-900 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900">{i.shortName}</Link>{n < all.length - 2 ? ", " : n === all.length - 2 ? " and " : "."}</span>
                ))}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className={`${wrap} py-16 sm:py-24`} aria-labelledby="how">
        <h2 id="how" className={h2}>How it works</h2>
        <div className="mt-10 grid gap-12 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-cream-300">
          {JOURNEYS.map((j) => (
            <div key={j.who} className="flex flex-col lg:px-8 lg:first:pl-0 lg:last:pr-0">
              <h3 className="display text-2xl font-bold text-ink-900">{j.who}</h3>
              <ol className="mt-5 flex-1 space-y-4">
                {j.steps.map((t, i) => (
                  <li key={t} className="grid grid-cols-[1.75rem_1fr] text-ink-700"><span className="display text-xl font-bold leading-snug text-emerald-700">{i + 1}</span>{t}</li>
                ))}
              </ol>
              <Link href={j.href} className={`${more} mt-6 self-start`}>{j.cta}</Link>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-lagoon-100" aria-labelledby="trust">
        <div className={`${wrap} grid gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_1.7fr] lg:gap-16`}>
          <div>
            <h2 id="trust" className={h2}>What our labels promise, and what they don&apos;t</h2>
            <p className="mt-4 text-ink-700">A label appears only after that exact check is done. If you don&apos;t see one, we haven&apos;t checked.</p>
            <Link href="/safety" className={`${more} mt-6 inline-block`}>How to rent safely</Link>
          </div>
          <dl className="border-t border-ink-900/20">
            {LABELS_MEAN.map(({ term, yes, no }) => (
              <div key={term} className="grid gap-1 border-b border-ink-900/20 py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                <dt className="font-bold text-ink-900">{term}</dt>
                <dd className="text-ink-800">{yes} <span className="block text-ink-600">It doesn&apos;t mean: {no}</span></dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="landlords" className={`${wrap} py-16 sm:py-24`} aria-labelledby="landlords-h">
        <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <h2 id="landlords-h" className="text-4xl font-bold leading-[0.98] tracking-[-0.02em] text-ink-900 sm:text-6xl">Own a property? Find your next tenant without paying an agent.</h2>
          <div>
            <p className="text-lg text-ink-700">Listing is free. Rent and deposits go straight from your tenant to you.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href={actor?.role === "landlord" ? "/landlord/listings/new" : "/list"} className={buttonClass("primary", "lg")}>List your property</Link>
              {!actor ? <Link href="/login" className={buttonClass("outline", "lg")}>Sign in</Link> : null}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function HomeRow({ item: i }: { item: Item }) {
  return (
    <Link href={`/homes/${i.id}`} className="group grid grid-cols-[7.5rem_1fr] gap-4 py-4 sm:grid-cols-[9rem_1fr]">
      <span className="block aspect-[4/3] overflow-hidden rounded-xl bg-cream-200">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {i.imageUrl ? <img src={i.imageUrl} alt="" loading="lazy" className="size-full object-cover" /> : null}
      </span>
      <span className="min-w-0 self-center">
        <span className="tabular display block text-lg font-bold text-ink-900">{nairaFromKobo(i.annualRentKobo || i.rentKobo)} <span className="font-sans text-sm font-normal text-ink-500">a year</span></span>
        <span className="line-clamp-1 font-semibold text-ink-900 underline-offset-4 group-hover:underline">{i.title}</span>
        <span className="line-clamp-1 text-sm text-ink-600">{i.location.neighbourhood}, {i.location.lga}</span>
      </span>
    </Link>
  );
}
