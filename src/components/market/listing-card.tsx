import { BadgeCheck, Bath, BedDouble, Camera, Clock, Star } from "lucide-react";
import Link from "next/link";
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
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold shadow-sm", level === "property_verified" ? "text-emerald-800" : "text-ink-800", className)}>
      <BadgeCheck className="size-3.5" aria-hidden /> {label}
    </span>
  );
}

export function ListingCard({ item, canSave, hrefBase = "/homes", demo: demoProp = false }: { item: Card; canSave?: boolean; hrefBase?: string; demo?: boolean }) {
  // Demo homes always open their own /demo page and are always labelled, wherever they're shown.
  const demo = demoProp || item.id.startsWith("demo-");
  if (demo) hrefBase = "/demo/homes";
  const confirmed = demo ? "Example home for demonstration" : confirmedLabel(item.lastConfirmedAt);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-cream-300 bg-white shadow-card transition-shadow hover:shadow-pop">
      <Link href={`${hrefBase}/${item.id}`} className="flex flex-1 flex-col focus-visible:outline-offset-[-2px]">
        <div className="relative aspect-[4/3] overflow-hidden bg-cream-200">
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt={item.title} loading="lazy" decoding="async" className="size-full object-cover text-transparent transition-transform duration-500 group-hover:scale-[1.03]" />
          ) : (
            <div className="grid size-full place-items-center bg-gradient-to-br from-cream-100 to-cream-300 text-ink-500">
              <span className="flex flex-col items-center gap-1.5 text-xs font-semibold">
                <Camera className="size-7" aria-hidden />
                Awaiting photographs
              </span>
            </div>
          )}
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {demo ? <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-ink-900">Demo</span> : null}
            {item.featured ? <span className="inline-flex items-center gap-1 rounded-full bg-ink-900/85 px-2 py-0.5 text-[11px] font-bold text-white"><Star className="size-3" aria-hidden /> Featured</span> : null}
            {item.noAgencyFee ? <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-ink-900">No agency fee</span> : null}
            <VerificationPill level={item.verification} />
          </div>
          {item.imageCount > 1 ? <span className="absolute bottom-2 right-2 rounded-md bg-ink-900/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">{item.imageCount} photos</span> : null}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <p className="tabular text-lg font-extrabold tracking-tight text-ink-900">
            {nairaFromKobo(item.rentKobo)}
            <span className="text-sm font-semibold text-ink-500">{PERIOD[item.rentPeriod as keyof typeof PERIOD]}</span>
            {item.negotiable ? <span className="ml-2 align-middle text-[11px] font-semibold text-ink-500">Negotiable</span> : null}
          </p>
          <h3 className="line-clamp-1 font-bold text-ink-900">{item.title}</h3>
          <p className="line-clamp-1 text-sm text-ink-600">
            {item.location.neighbourhood}, {item.location.lga} · {CATEGORY_LABELS[item.category as ListingCategory] ?? item.category}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-ink-600">
            {item.category !== "commercial" ? <span className="inline-flex items-center gap-1"><BedDouble className="size-3.5" aria-hidden />{item.bedrooms} bed</span> : null}
            <span className="inline-flex items-center gap-1"><Bath className="size-3.5" aria-hidden />{item.bathrooms} bath</span>
            {item.facilities.slice(0, 2).map((f) => <span key={f}>{FACILITY_LABELS[f as ListingFacility] ?? f}</span>)}
          </div>
          {item.moveInTotalKobo > item.rentKobo ? <p className="tabular text-xs text-ink-600">Total to move in: <strong className="text-ink-900">{nairaFromKobo(item.moveInTotalKobo)}</strong></p> : null}
          {item.commute ? (
            <div className="rounded-xl bg-cream-100 p-2.5 text-xs text-ink-700">
              <p className="tabular">
                {formatNaira(Math.round(item.annualRentKobo / 1200))}/mo rent + {formatNaira(item.commute.typicalNaira)}/mo commute ={" "}
                <strong className="font-extrabold text-ink-900">{formatNaira(item.commute.trueCostTypicalNaira)} true cost</strong>
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-ink-500"><Clock className="size-3" aria-hidden />~{item.commute.oneWayMinutes} min to {item.commute.destination}{item.commute.affordability ? ` · ${item.commute.affordability}` : ""}</p>
            </div>
          ) : null}
          <p className="mt-auto pt-1 text-xs text-ink-400">{confirmed ?? relativeDate(item.publishedAt)}</p>
        </div>
      </Link>
      {canSave && !demo ? (
        <div className="absolute right-3 top-3">
          <SaveButton listingId={item.id} initial={Boolean(item.saved)} compact />
        </div>
      ) : null}
    </article>
  );
}

export function ListingGrid({ items, canSave, hrefBase, demo }: { items: Card[]; canSave?: boolean; hrefBase?: string; demo?: boolean }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => <ListingCard key={i.id} item={i} canSave={canSave} hrefBase={hrefBase} demo={demo} />)}
    </div>
  );
}
