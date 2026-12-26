import type { Metadata } from "next";
import Link from "next/link";
import { RoomPlan } from "@/components/home/room-plan";
import { ConnectButton, LIFESTYLE_LABELS, LikeButton, ScoreRing } from "@/components/market/roommate-ui";
import { Button, buttonClass } from "@/components/ui/button";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { formatKobo } from "@/lib/money";
import { getActor } from "@/server/auth/current";
import { filterOptions, flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";
import { discoverQuery, discoverRoommates } from "@/server/services/roommates";
import { connectDb } from "@/server/db";
import { Institution } from "@/server/models";

export const metadata: Metadata = {
  title: `Find a roommate — ${APP_NAME}`,
  description: "Match with people looking to share a home, based on budget, location, move-in date and lifestyle.",
};

const k = (kobo: number) => formatKobo(kobo).replace(/\.00$/, "");

export default async function RoommatesPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await getActor();
  const sp = flattenParams(await searchParams);

  if (!actor || actor.role !== "tenant") {
    return (
      <main id="main" className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <h1 className="text-5xl font-bold leading-none tracking-[-0.03em] text-ink-900 sm:text-6xl">Find a roommate</h1>
          <p className="mt-5 max-w-prose text-lg text-ink-700">Create a private profile, see a compatibility score for each person, and chat only once you&apos;ve both agreed to connect.</p>
          {!actor ? (
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register?role=tenant&next=/roommates/profile" className={buttonClass("primary", "lg")}>Get started</Link>
              <Link href="/login?next=/roommates" className={buttonClass("outline", "lg")}>Sign in</Link>
            </div>
          ) : (
            <p className="mt-7 border-l-4 border-ink-900 pl-4 text-ink-700">Roommate matching is for renter accounts.</p>
          )}
          <dl className="mt-10 divide-y divide-cream-300 border-y border-cream-300">
            {[
              ["Matched on what matters", "Budget, area, move-in date and lifestyle habits like cleanliness, smoking, guests and sleep."],
              ["Never on who you are", "We don't ask about or match on ethnicity, religion, tribe or similar characteristics."],
              ["You control visibility", "Hide your profile at any time, choose what others see, and block or report anyone."],
            ].map(([t, b]) => (
              <div key={t} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[13rem_1fr]">
                <dt className="font-bold text-ink-900">{t}</dt>
                <dd className="text-ink-600">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
        <RoomPlan className="order-first w-full max-w-sm lg:order-none lg:max-w-none" />
      </main>
    );
  }

  const parsed = discoverQuery.safeParse(sp);
  const q = parsed.success ? parsed.data : discoverQuery.parse({});
  // Institution filter accepts a slug from the URL; the service expects an id.
  if (sp.institution && !/^[a-f0-9]{24}$/i.test(sp.institution)) {
    await connectDb();
    const inst = await Institution.findOne({ slug: sp.institution }).select("_id").lean();
    q.institution = inst?._id.toString();
  }
  const [result, opts] = await Promise.all([discoverRoommates(actor, q), filterOptions(actor)]);

  if (result.needsProfile) {
    return (
      <main id="main" className="mx-auto max-w-2xl space-y-5 px-4 py-14 sm:px-6">
        <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Create your roommate profile</h1>
        <p className="text-ink-600">Tell us your budget, preferred areas, move-in date and a few lifestyle habits. You choose what others can see.</p>
        <Link href="/roommates/profile" className={buttonClass("accent", "lg")}>Create profile</Link>
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Find a roommate</h1>
          <p className="mt-2 text-ink-600">Ranked by compatibility with your profile.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/tenant/roommates" className={buttonClass("outline", "md")}>My requests & groups</Link>
          <Link href="/roommates/profile" className={buttonClass("ghost", "md")}>Edit my profile</Link>
        </div>
      </div>
      <form method="get" className="grid gap-3 rounded-2xl border border-cream-300 bg-white p-4 sm:grid-cols-5">
        <label className="text-xs font-semibold text-ink-600">
          Area
          <input name="area" defaultValue={sp.area ?? ""} placeholder="e.g. Yaba" className="mt-1 h-11 w-full rounded-xl border border-cream-300 px-3 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold text-ink-600">
          Occupation
          <select name="occupation" defaultValue={sp.occupation ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal">
            <option value="">Anyone</option>
            <option value="student">Students</option>
            <option value="professional">Working professionals</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-ink-600">
          Institution
          <select name="institution" defaultValue={sp.institution ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal">
            <option value="">Any</option>
            {opts.institutions.map((i) => <option key={i.slug} value={i.slug}>{i.shortName}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink-600">
          Minimum match
          <select name="min_score" defaultValue={sp.min_score ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal">
            <option value="">Any</option>
            {[50, 60, 70, 80].map((s) => <option key={s} value={s}>{s}%+</option>)}
          </select>
        </label>
        <div className="flex items-end"><Button type="submit" className="h-11 w-full">Filter</Button></div>
      </form>

      {result.items.length ? (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {result.items.map(({ profile: p, match, liked, request }) => (
            <li key={p.id} className="flex flex-col rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/roommates/${p.id}`} className="text-lg font-bold text-ink-900 hover:text-emerald-700">{p.displayName}</Link>
                  <p className="text-sm text-ink-600">
                    {[p.occupation === "student" ? "Student" : p.occupation === "professional" ? "Working professional" : p.occupation ? "Other" : null, p.institution].filter(Boolean).join(" · ") || "Details hidden"}
                  </p>
                </div>
                <ScoreRing score={match.score} />
              </div>
              <dl className="mt-3 space-y-1 text-sm text-ink-700">
                {p.budget ? <div><dt className="inline font-semibold">Budget: </dt><dd className="tabular inline">{k(p.budget.minKobo)} – {k(p.budget.maxKobo)}/mo</dd></div> : null}
                {p.preferredAreas.length ? <div><dt className="inline font-semibold">Areas: </dt><dd className="inline">{p.preferredAreas.slice(0, 3).join(", ")}</dd></div> : null}
                <div><dt className="inline font-semibold">Move-in: </dt><dd className="inline">{new Date(p.moveInDate).toLocaleDateString("en-NG", { month: "short", year: "numeric" })}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[LIFESTYLE_LABELS.smoking![p.lifestyle.smoking], LIFESTYLE_LABELS.sleep![p.lifestyle.sleep], LIFESTYLE_LABELS.guests![p.lifestyle.guests]].map((t) => (
                  <span key={t} className="rounded-full bg-cream-100 px-2.5 py-1 text-xs font-semibold text-ink-700">{t}</span>
                ))}
              </div>
              {match.shared.length ? <p className="mt-3 text-xs text-emerald-800">In common: {match.shared.slice(0, 4).join(", ")}</p> : null}
              {match.differences.length ? <p className="mt-1 text-xs text-amber-700">Differs on: {match.differences.slice(0, 3).join(", ")}</p> : null}
              <div className="mt-auto flex items-center gap-2 pt-4">
                <LikeButton userId={p.userId} initial={liked} />
                <ConnectButton userId={p.userId} name={p.displayName} request={request} />
                <Link href={`/roommates/${p.id}`} className="ml-auto text-sm font-semibold text-ink-600 hover:text-ink-900">View</Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-cream-300 bg-white p-10 text-center">
          <p className="font-bold text-ink-900">No matches yet</p>
          <p className="mt-1 text-sm text-ink-600">Try removing a filter, or check back later.</p>
        </div>
      )}
      <Pagination page={q.page} pageSize={24} total={result.total} hrefFor={(p) => `/roommates${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} />
    </main>
  );
}
