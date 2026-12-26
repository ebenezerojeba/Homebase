import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { nairaFromKobo } from "@/lib/money";
import type { myExitListings } from "@/server/services/exit-listings";
import { ExitStatusBadge } from "./labels";

type Row = Awaited<ReturnType<typeof myExitListings>>[number];

export function ExitListingRows({ items, base }: { items: Row[]; base: string }) {
  return (
    <ul className="divide-y divide-cream-300 border-y border-cream-300">
      {items.map((l) => (
        <li key={l.id}>
          <Link href={`${base}/${l.id}`} className="group grid grid-cols-[5.5rem_1fr] gap-4 py-4 sm:grid-cols-[8rem_1fr_auto] sm:items-center">
            <span className="block aspect-[4/3] overflow-hidden rounded-xl bg-cream-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.imageUrl ? <img src={l.imageUrl} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-xs font-semibold text-ink-500">No photos</span>}
            </span>
            <span className="min-w-0">
              <ExitStatusBadge status={l.status} paused={l.paused} />
              <span className="mt-1 block truncate font-bold text-ink-900 underline-offset-4 group-hover:underline">{l.title}</span>
              <span className="block text-sm text-ink-600">{l.neighbourhood}, {l.lga}. Free {formatDate(l.availableFrom)}</span>
              <span className="tabular block text-sm text-ink-600">{nairaFromKobo(l.annualRentKobo)} a year</span>
            </span>
            <span className="tabular col-span-2 flex gap-6 text-sm text-ink-600 sm:col-span-1 sm:text-right">
              {([["Views", l.stats.views], ["Enquiries", l.stats.enquiries], ["Visits", l.stats.inspections]] as const).map(([k, n]) => <span key={k}><span className="display block text-xl font-bold text-ink-900">{n}</span>{k}</span>)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
