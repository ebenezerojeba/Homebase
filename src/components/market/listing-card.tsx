import { BadgeCheck, Camera, Clock } from "lucide-react";
import Link from "next/link";
import { ViewTransition } from "react";
import { CATEGORY_LABELS, FACILITY_LABELS, type ListingCategory, type ListingFacility } from "@/lib/marketplace";
import { formatNaira, nairaFromKobo } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { ListingCard as Card } from "@/server/services/listings";
import { SaveButton } from "./save-button";

const PERIOD = { annual: "/yr", quarterly: "/qtr", monthly: "/mo", nightly: "/night" } as const;

export function relativeDate(iso: string | null) {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  return days <= 0 ? "Listed today" : days === 1 ? "Listed yesterday" : days < 30 ? `Listed ${days} days ago` : `Listed ${new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}`;
}

function confirmedLabel(iso: string | null) {
  if (!iso) return null;
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000));
  return days === 0 ? "Confirmed available today" : days === 1 ? "Confirmed available yesterday" : `Confirmed available ${days} days ago`;
}

const PILL: Record<string, string> = { property_verified: "Verified", inspected: "Inspected by Homebase", documents_reviewed: "Ownership checked" };

/** Badge only for checks Homebase actually completed; nothing is shown for unchecked listings. */
export function VerificationPill({ level, className }: { level: string; className?: string }) {
  const label = PILL[level];
  if (!label) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-bold", level === "property_verified" ? "text-emerald-800" : "text-ink-800", className)}>
      <BadgeCheck className="size-3.5" aria-hidden /> {label}
    </span>
  );
}

/** `morph` links the photo to the gallery on the listing page. Use it only where each home appears once. */
export function ListingCard({ item, canSave, hrefBase = "/homes", morph }: { item: Card; canSave?: boolean; hrefBase?: string; morph?: boolean }) {
  const confirmed = confirmedLabel(item.lastConfirmedAt);
  const facts = [
    item.category !== "commercial" && item.bedrooms ? `${item.bedrooms} bed` : null,
    `${item.bathrooms} bath`,
    ...item.facilities.slice(0, 2).map((f) => FACILITY_LABELS[f as ListingFacility] ?? f),
  ].filter(Boolean);
  const photo = (
    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-cream-200">
      {item.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.imageUrl} alt={item.title} loading="lazy" decoding="async" className="size-full object-cover text-transparent transition-transform duration-500 group-hover:scale-[1.025]" />
      ) : (
        <div className="grid size-full place-items-center text-sm font-semibold text-ink-500">
          <span className="flex flex-col items-center gap-1.5"><Camera className="size-6" aria-hidden /> Awaiting photographs</span>
        </div>
      )}
      <div className="absolute left-3 top-3 flex max-w-[75%] flex-wrap gap-1.5">
        {item.featured ? <span className="rounded-lg bg-ink-900 px-2 py-1 text-xs font-bold text-white">Featured</span> : null}
        <VerificationPill level={item.verification} />
      </div>
      {item.imageCount > 1 ? <span className="absolute bottom-3 right-3 rounded-lg bg-ink-900/75 px-2 py-0.5 text-xs font-semibold text-white">{item.imageCount} photos</span> : null}
    </div>
  );
  return (
    <article className="group relative">
      <Link href={`${hrefBase}/${item.id}`} className="block rounded-2xl focus-visible:outline-offset-4">
        {morph ? <ViewTransition name={`home-${item.id}`} share="photo" default="none">{photo}</ViewTransition> : photo}
        <div className="pt-3.5">
          <p className="tabular flex flex-wrap items-baseline gap-x-1.5">
            <span className="display text-xl font-bold text-ink-900">{nairaFromKobo(item.rentKobo)}</span>
            <span className="text-sm text-ink-500">{PERIOD[item.rentPeriod as keyof typeof PERIOD]}{item.negotiable ? ", negotiable" : ""}</span>
          </p>
          <h3 className="mt-0.5 line-clamp-1 font-bold text-ink-900 decoration-ink-300 underline-offset-4 group-hover:underline">{item.title}</h3>
          <p className="line-clamp-1 text-sm text-ink-600">{item.location.neighbourhood}, {item.location.lga}. {CATEGORY_LABELS[item.category as ListingCategory] ?? item.category}</p>
          <p className="mt-1 line-clamp-1 text-sm text-ink-600">{facts.join(", ")}</p>
          {item.moveInTotalKobo > item.rentKobo ? <p className="tabular mt-2 text-sm text-ink-600">Total to move in: <strong className="text-ink-900">{nairaFromKobo(item.moveInTotalKobo)}</strong></p> : null}
          {item.noAgencyFee ? <p className="mt-2 text-sm font-bold text-emerald-700">No agency fee</p> : null}
          {item.commute ? (
            <div className="mt-2 border-l-2 border-emerald-600 pl-3 text-sm text-ink-700">
              <p className="tabular">
                {formatNaira(Math.round(item.annualRentKobo / 1200))}/mo rent + {formatNaira(item.commute.typicalNaira)}/mo commute ={" "}
                <strong className="font-extrabold text-ink-900">{formatNaira(item.commute.trueCostTypicalNaira)} true cost</strong>
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-ink-500"><Clock className="size-3.5" aria-hidden />About {item.commute.oneWayMinutes} min to {item.commute.destination}{item.commute.affordability ? `. ${item.commute.affordability}` : ""}</p>
            </div>
          ) : null}
          <p className="mt-2 text-xs text-ink-500">{confirmed ?? relativeDate(item.publishedAt)}</p>
        </div>
      </Link>
      {canSave ? (
        <div className="absolute right-3 top-3">
          <SaveButton listingId={item.id} initial={Boolean(item.saved)} compact />
        </div>
      ) : null}
    </article>
  );
}

export function ListingGrid({ items, canSave, hrefBase, morph }: { items: Card[]; canSave?: boolean; hrefBase?: string; morph?: boolean }) {
  return (
    <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => <ListingCard key={i.id} item={i} canSave={canSave} hrefBase={hrefBase} morph={morph} />)}
    </div>
  );
}
