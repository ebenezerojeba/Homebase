import { BedSingle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button, buttonClass } from "@/components/ui/button";
import { Pagination } from "@/components/ui/misc";
import { APP_NAME } from "@/lib/brand";
import { formatKobo } from "@/lib/money";
import { LAUNCH_STATES } from "@/lib/launch";
import { getActor } from "@/server/auth/current";
import { flattenParams, toQueryString, type RawParams } from "@/server/services/market-ui";
import { roomSearchQuery, searchRoomShares } from "@/server/services/roommates";

export const metadata: Metadata = {
  title: `Rooms to share — ${APP_NAME}`,
  description: "Rooms offered by renters whose landlord allows sharing. Split the rent and find a flatmate.",
};

const ROOM_TYPE_LABELS: Record<string, string> = { private_room: "Private room", ensuite_room: "Ensuite room", shared_room: "Shared room" };

export default async function RoomsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await getActor();
  const sp = flattenParams(await searchParams);
  const parsed = roomSearchQuery.safeParse(sp);
  const q = parsed.success ? parsed.data : roomSearchQuery.parse({});
  const result = await searchRoomShares(q);
  return (
    <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900 sm:text-5xl">Rooms to share</h1>
          <p className="mt-2 text-ink-600">Offered by renters who&apos;ve confirmed their landlord or tenancy agreement allows sharing.</p>
        </div>
        {actor?.role === "tenant" ? <Link href="/rooms/new" className={buttonClass("accent", "md")}>Offer a room</Link> : !actor ? <Link href="/login?next=/rooms/new" className={buttonClass("outline", "md")}>Offer a room</Link> : null}
      </div>
      <form method="get" className="grid gap-3 rounded-2xl border border-cream-300 bg-white p-4 sm:grid-cols-5">
        <label className="text-xs font-semibold text-ink-600">State
          <select name="state" defaultValue={sp.state ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal"><option value="">Any</option>{LAUNCH_STATES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="text-xs font-semibold text-ink-600">City<input name="city" defaultValue={sp.city ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 px-3 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-ink-600">Room type
          <select name="room_type" defaultValue={sp.room_type ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal"><option value="">Any</option>{Object.entries(ROOM_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="text-xs font-semibold text-ink-600">Max per month (₦)<input name="max_monthly" inputMode="numeric" defaultValue={sp.max_monthly ?? ""} className="mt-1 h-11 w-full rounded-xl border border-cream-300 px-3 text-sm font-normal" /></label>
        <div className="flex items-end"><Button type="submit" className="h-11 w-full">Search</Button></div>
      </form>
      {result.items.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((r) => (
            <li key={r._id.toString()} className="overflow-hidden rounded-2xl border border-cream-300 bg-white shadow-card">
              <Link href={`/rooms/${r._id}`} className="block">
                <div className="aspect-[4/3] bg-cream-200">
                  {r.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.imageUrl} alt={r.title} loading="lazy" className="size-full object-cover" />
                  ) : <div className="grid size-full place-items-center text-ink-400"><BedSingle className="size-8" aria-hidden /></div>}
                </div>
                <div className="space-y-1 p-4">
                  <p className="tabular text-lg font-extrabold text-ink-900">{formatKobo(r.contributionKobo).replace(/\.00$/, "")}<span className="text-sm font-semibold text-ink-500">/{r.contributionPeriod === "monthly" ? "mo" : "yr"}</span></p>
                  <h2 className="line-clamp-1 font-bold text-ink-900">{r.title}</h2>
                  <p className="text-sm text-ink-600">{r.address.neighbourhood}, {r.address.city} · {ROOM_TYPE_LABELS[r.roomType]}</p>
                  <p className="text-xs text-ink-500">Available {new Date(r.availableFrom) <= new Date() ? "now" : new Date(r.availableFrom).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-cream-300 bg-white p-10 text-center">
          <p className="font-bold text-ink-900">No rooms match yet</p>
          <p className="mt-1 text-sm text-ink-600">Try another area, or <Link href="/roommates" className="font-semibold text-emerald-700 hover:underline">find a roommate</Link> and look for a home together.</p>
        </div>
      )}
      <Pagination page={q.page} pageSize={24} total={result.total} hrefFor={(p) => `/rooms${toQueryString(sp, { page: p === 1 ? null : String(p) })}`} />
    </main>
  );
}
