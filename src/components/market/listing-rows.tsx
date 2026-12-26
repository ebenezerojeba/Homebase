import Link from "next/link";
import { CATEGORY_LABELS, type ListingCategory } from "@/lib/marketplace";
import { nairaFromKobo } from "@/lib/money";
import type { ListingCard as Card } from "@/server/services/listings";
import { VerificationPill } from "./listing-card";
import { SaveButton } from "./save-button";

const PERIOD: Record<string, string> = { annual: "a year", quarterly: "a quarter", monthly: "a month", nightly: "a night" };

/** Compact view for comparing many homes: the same facts in the same place on every row. */
export function ListingRows({ items, canSave }: { items: Card[]; canSave?: boolean }) {
  return (
    <ul className="divide-y divide-cream-300 border-b border-cream-300">
      {items.map((i) => (
        <li key={i.id}>
          <article className="group relative grid grid-cols-[7rem_1fr] gap-x-4 py-4 sm:grid-cols-[11rem_1fr_auto] sm:gap-x-6">
            <div className="aspect-[4/3] overflow-hidden rounded-xl bg-cream-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {i.imageUrl ? <img src={i.imageUrl} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center px-2 text-center text-xs font-semibold text-ink-500">Awaiting photographs</span>}
            </div>
            <div className="min-w-0 self-center">
              <h3 className="font-bold text-ink-900 underline-offset-4 group-hover:underline"><Link href={`/homes/${i.id}`} className="after:absolute after:inset-0">{i.title}</Link></h3>
              <p className="text-sm text-ink-600">{i.location.neighbourhood}, {i.location.lga}</p>
              <p className="text-sm text-ink-600">{CATEGORY_LABELS[i.category as ListingCategory] ?? i.category}{i.bedrooms ? `, ${i.bedrooms} bed` : ""}, {i.bathrooms} bath</p>
              <VerificationPill level={i.verification} className="mt-1.5 px-0" />
            </div>
            <div className="col-span-2 mt-3 flex items-center justify-between gap-6 sm:col-span-1 sm:mt-0 sm:flex-col sm:items-end sm:justify-center sm:gap-1">
              <p className="tabular sm:text-right"><span className="display text-xl font-bold text-ink-900">{nairaFromKobo(i.rentKobo)}</span> <span className="text-sm text-ink-500">{PERIOD[i.rentPeriod] ?? ""}</span></p>
              <p className="tabular text-sm text-ink-600">{nairaFromKobo(i.moveInTotalKobo)} to move in</p>
              {canSave ? <div className="relative z-10 sm:mt-1"><SaveButton listingId={i.id} initial={Boolean(i.saved)} compact /></div> : null}
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
