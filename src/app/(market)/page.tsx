import { BadgeCheck, Calculator, ClipboardCheck, GraduationCap, HandCoins, Receipt, ScrollText, Search, ShieldCheck, Users, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingGrid } from "@/components/market/listing-card";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { CATEGORY_LABELS, LISTING_CATEGORIES } from "@/lib/marketplace";
import { LAUNCH_AREA_LABEL, LAUNCH_STATES } from "@/lib/launch";
import { getActor } from "@/server/auth/current";
import { homepageSections, type ListingCard } from "@/server/services/listings";
import { demoCards } from "@/lib/demo-mode";
import { filterOptions } from "@/server/services/market-ui";

export const metadata: Metadata = {
  title: `${APP_NAME} — rent directly from landlords, no agency fees`,
  description: "Find homes, student housing, rooms and roommates in Lagos. Rent directly from landlords with a clear cost breakdown and no tenant agency fees.",
};

const tools = [
  { icon: ScrollText, title: "One shared record", body: "Agreed terms, payments, receipts and repairs, timestamped and visible to landlord and tenant." },
  { icon: ClipboardCheck, title: "Payments you can trust", body: "Online payments verified with the provider; transfers count only after the landlord confirms them." },
  { icon: Receipt, title: "Receipts and statements", body: "Receipts only for confirmed payments, and statements that reconcile with the ledger." },
  { icon: Wrench, title: "Repairs with accountability", body: "Report with photos, follow progress and confirm when it's fixed." },
];

export default async function Home() {
  const actor = await getActor();
  const [s, opts] = await Promise.all([homepageSections(actor), filterOptions(actor)]);
  const canSave = Boolean(actor);
  const sections: { key: string; title: string; blurb: string; href: string; items: ListingCard[] }[] = [
    { key: "featured", title: "Featured homes", blurb: "Chosen by the Homebase team from live, recently confirmed listings.", href: "/homes", items: s.featured },
    { key: "recent", title: "Recently added", blurb: "Straight from landlords and their authorised representatives.", href: "/homes?sort=newest", items: s.recent },
    { key: "verified", title: "Verified by Homebase", blurb: "Landlord contact confirmed, ownership documents reviewed and the property inspected.", href: "/homes?verified=true", items: s.verified },
    { key: "affordable", title: "Most affordable", blurb: "Lowest rent first, with every charge shown.", href: "/homes?sort=price_asc", items: s.affordable },
    { key: "student", title: "Student accommodation", blurb: "Hostels and homes near Lagos campuses.", href: "/homes?student_friendly=true", items: s.student },
    { key: "shared", title: "Shared apartments", blurb: "Split the rent in a shared flat or co-living space.", href: "/homes?accommodation=shared", items: s.shared },
  ].filter((x) => x.items.length > 0);
  const demo = demoCards();
  return (
    <main id="main">
      <section className="relative overflow-hidden bg-ink-900 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-emerald-600/20 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-12 sm:px-6 lg:pb-20 lg:pt-16">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-500">
            <HandCoins className="size-3.5" aria-hidden /> Now live in {LAUNCH_AREA_LABEL} · No agency fees for tenants
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-6xl">Rent directly from the landlord.</h1>
          <p className="mt-4 max-w-2xl text-lg text-ink-300">
            Homes, student housing, rooms and roommates in {LAUNCH_AREA_LABEL} — every cost shown upfront, and the true monthly cost including your commute.
          </p>
          <form action="/homes" method="get" className={`mt-8 grid max-w-4xl gap-2 rounded-2xl bg-white p-2 shadow-pop ${LAUNCH_STATES.length > 1 ? "sm:grid-cols-[1fr_180px_180px_auto]" : "sm:grid-cols-[1fr_200px_auto]"}`} role="search" aria-label="Find a home">
            <label className="sr-only" htmlFor="hero-q">Area or keyword</label>
            <input id="hero-q" name="q" placeholder="Area in Lagos, e.g. Yaba, Lekki, Ikeja" className="h-12 rounded-xl px-4 text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-3 focus:ring-emerald-600/20" />
            {LAUNCH_STATES.length > 1 ? (
              <>
                <label className="sr-only" htmlFor="hero-state">State</label>
                <select id="hero-state" name="state" defaultValue="" className="h-12 rounded-xl border border-cream-200 bg-white px-3 text-sm text-ink-900">
                  <option value="">Any state</option>
                  {LAUNCH_STATES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </>
            ) : null}
            <label className="sr-only" htmlFor="hero-cat">Type</label>
            <select id="hero-cat" name="category" defaultValue="" className="h-12 rounded-xl border border-cream-200 bg-white px-3 text-sm text-ink-900">
              <option value="">Any type</option>
              {LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
            <button className={buttonClass("accent", "lg", "h-12")}><Search className="size-4" aria-hidden /> Search</button>
          </form>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            {([
              ["/homes?no_agency_fee=true", "No agency fee"],
              ["/homes?verified=true", "Verified listings"],
              ["/homes?category=self_contained", "Self-contained"],
              ["/homes?category=mini_flat", "Mini flats"],
              ["/homes?available_now=true", "Available now"],
            ] as const).map(([href, l]) => (
              <Link key={href} href={href} className="rounded-full border border-white/20 px-3 py-1.5 font-semibold text-white/90 hover:bg-white/10">{l}</Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: "/homes", icon: Search, title: "Find a home", body: "Flats, self-contains, duplexes and more, listed by landlords." },
            { href: "/student", icon: GraduationCap, title: "Student housing", body: "Search by campus and approximate distance." },
            { href: "/roommates", icon: Users, title: "Find a roommate", body: "Match on budget, location and lifestyle — not on who you are." },
            { href: "/tools/true-cost-calculator", icon: Calculator, title: "True cost calculator", body: "Rent + utilities + commute, per month." },
          ].map((c) => (
            <Link key={c.href} href={c.href} className="group rounded-2xl border border-cream-300 bg-white p-5 shadow-card transition-shadow hover:shadow-pop">
              <span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><c.icon className="size-5" aria-hidden /></span>
              <h2 className="mt-3 font-bold text-ink-900 group-hover:text-emerald-700">{c.title}</h2>
              <p className="mt-1 text-sm text-ink-600">{c.body}</p>
            </Link>
          ))}
        </div>
      </section>

      {sections.map((sec) => (
        <section key={sec.key} className="mx-auto max-w-7xl px-4 pb-12 sm:px-6" aria-labelledby={`sec-${sec.key}`}>
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 id={`sec-${sec.key}`} className="text-2xl font-extrabold tracking-tight text-ink-900">{sec.title}</h2>
              <p className="text-sm text-ink-600">{sec.blurb}</p>
            </div>
            <Link href={sec.href} className="shrink-0 text-sm font-semibold text-emerald-700 hover:underline">See all</Link>
          </div>
          <ListingGrid items={sec.items} canSave={canSave} />
        </section>
      ))}

      {demo.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6" aria-labelledby="sec-demo">
          <div className="rounded-3xl border-2 border-dashed border-amber-400 bg-amber-50/60 p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 id="sec-demo" className="text-2xl font-extrabold tracking-tight text-ink-900">Example homes <span className="rounded-full bg-amber-400 px-2 py-0.5 align-middle text-xs font-extrabold uppercase">Demo</span></h2>
                <p className="text-sm text-ink-700">Fictional examples that show how Homebase works: verification checks, every charge itemised and the total to move in. They aren&apos;t available to rent.</p>
              </div>
              <Link href="/demo" className="shrink-0 text-sm font-semibold text-emerald-700 hover:underline">Explore the demo</Link>
            </div>
            <ListingGrid items={demo.slice(0, 6)} />
          </div>
        </section>
      ) : null}

      {s.areas.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6" aria-labelledby="sec-areas">
          <h2 id="sec-areas" className="text-2xl font-extrabold tracking-tight text-ink-900">Homes by neighbourhood</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {s.areas.map((a) => (
              <Link key={`${a.lga}-${a.neighbourhood}`} href={`/homes?lga=${encodeURIComponent(a.lga)}&neighbourhood=${encodeURIComponent(a.neighbourhood)}`} className="rounded-2xl border border-cream-300 bg-white px-4 py-3 shadow-card hover:border-emerald-600">
                <span className="block font-bold text-ink-900">{a.neighbourhood}</span>
                <span className="text-sm text-ink-600">{a.lga} · {a.count} home{a.count === 1 ? "" : "s"}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {s.total === 0 && !demo.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
          <div className="rounded-3xl border border-dashed border-cream-300 bg-white p-10 text-center">
            <p className="text-xl font-extrabold text-ink-900">We&apos;re adding Lagos homes now</p>
            <p className="mx-auto mt-2 max-w-xl text-sm text-ink-600">Homebase only shows homes listed by their landlords or authorised representatives, with real photos and confirmed prices. Nothing here is a placeholder, so this space fills up as landlords join.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link href="/list" className={buttonClass("primary")}>List your property free</Link>
              {actor ? <Link href="/homes" className={buttonClass("outline")}>Save a search for alerts</Link> : <Link href="/register" className={buttonClass("outline")}>Get alerts when homes are listed</Link>}
              <Link href="/demo" className={buttonClass("ghost")}>See how it works (demo)</Link>
            </div>
          </div>
        </section>
      ) : null}

      {opts.institutions.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Housing near campus</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {opts.institutions.map((i) => (
              <Link key={i.slug} href={`/student?institution=${i.slug}`} className="rounded-full border border-cream-300 bg-white px-4 py-2 text-sm font-semibold text-ink-800 hover:border-emerald-600 hover:text-emerald-700">
                {i.shortName} <span className="font-normal text-ink-500">· {i.city}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="border-y border-cream-300 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-3">
          {[
            { icon: HandCoins, title: "No tenant agency fees", body: "Listings marked “No agency fee” are posted by the landlord or a representative who has confirmed they won't charge you one. Every charge is listed before you enquire." },
            { icon: BadgeCheck, title: "Honest verification badges", body: "We only show “Documents reviewed” or “Property verified” after our team has checked. Unverified listings are clearly labelled — we never invent a badge." },
            { icon: ShieldCheck, title: "Built-in safety", body: "Chat inside the app without sharing your number, see the exact address only after a confirmed inspection, and report anything suspicious in two taps." },
          ].map((f) => (
            <div key={f.title}>
              <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-emerald-500"><f.icon className="size-5" aria-hidden /></span>
              <h3 className="mt-3 font-bold text-ink-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="landlords" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 rounded-3xl bg-ink-900 p-8 text-white lg:grid-cols-[1fr_1.4fr] lg:p-10">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Landlords: list free, then manage everything in one place.</h2>
            <p className="mt-3 text-ink-300">Reach renters directly, schedule inspections, review applications — and once a tenant moves in, keep rent, receipts and repairs on one shared record.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={actor?.role === "landlord" ? "/landlord/listings/new" : "/list"} className={buttonClass("accent", "lg")}>List your property</Link>
              {!actor ? <Link href="/login" className={buttonClass("outline", "lg", "border-white/20 bg-transparent text-white hover:bg-white/10")}>Sign in</Link> : null}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {tools.map((f) => (
              <div key={f.title}>
                <f.icon className="size-5 text-emerald-500" aria-hidden />
                <h3 className="mt-2 font-bold">{f.title}</h3>
                <p className="mt-1 text-sm text-ink-300">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
