import { Camera } from "lucide-react";
import Link from "next/link";
import { formatDate, toISODate } from "@/lib/dates";
import { EXIT_CATEGORY_LABELS } from "@/lib/exit-connect";
import { CATEGORY_LABELS, type ListingCategory } from "@/lib/marketplace";
import { nairaFromKobo } from "@/lib/money";
import type { ExitCard as Card } from "@/server/services/exit-listings";
import { ApprovalBadge, LandlordIdBadge, VacancyTag } from "./labels";

export function ExitCard({ item: i }: { item: Card }) {
  const upcoming = new Date(i.availableFrom) > new Date();
  return (
    <article className="group relative">
      <Link href={i.href} className="block rounded-2xl focus-visible:outline-offset-4">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-cream-200">
          {i.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.imageUrl} alt={i.title} loading="lazy" decoding="async" className="size-full object-cover text-transparent transition-transform duration-500 group-hover:scale-[1.025]" />
          ) : (
            <span className="grid size-full place-items-center text-sm font-semibold text-ink-500"><span className="flex flex-col items-center gap-1.5"><Camera className="size-6" aria-hidden /> Awaiting photographs</span></span>
          )}
          <VacancyTag availableFrom={i.availableFrom} className="absolute left-3 top-3" />
          {i.imageCount > 1 ? <span className="absolute bottom-3 right-3 rounded-lg bg-ink-900/75 px-2 py-0.5 text-xs font-semibold text-white">{i.imageCount} photos</span> : null}
        </div>
        <div className="pt-3.5">
          <p className="text-sm font-semibold text-emerald-700">{EXIT_CATEGORY_LABELS[i.category]}</p>
          <h3 className="mt-0.5 line-clamp-1 font-bold text-ink-900 decoration-ink-300 underline-offset-4 group-hover:underline">{i.title}</h3>
          <p className="line-clamp-1 text-sm text-ink-600">{i.neighbourhood}, {i.lga}. {CATEGORY_LABELS[i.homeType as ListingCategory] ?? i.homeType}</p>
          <p className="tabular mt-2 flex items-baseline gap-1.5">
            <span className="display text-xl font-bold text-ink-900">{nairaFromKobo(i.annualRentKobo)}</span>
            <span className="text-sm text-ink-500">a year{i.rentPeriod === "monthly" ? ", paid monthly" : ""}</span>
          </p>
          <p className="tabular text-sm text-ink-600">
            {i.extraChargesKobo > 0 ? <>plus {nairaFromKobo(i.extraChargesKobo)} in other move-in charges</> : "No other move-in charges declared"}
            {i.noAgencyFee ? <span className="font-semibold text-emerald-700">, no agency fee</span> : null}
          </p>
          {i.approvalLevel || i.landlordIdentityVerified ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {i.approvalLevel ? <ApprovalBadge level={i.approvalLevel} /> : null}
              {i.landlordIdentityVerified ? <LandlordIdBadge /> : null}
            </div>
          ) : null}
          <p className="mt-3 text-xs text-ink-500">
            {upcoming ? <>Expected to be free <time dateTime={toISODate(new Date(i.availableFrom))}>{formatDate(i.availableFrom)}</time></> : "Free to move into now"}
            {i.publishedAt ? <>. Listed <time dateTime={toISODate(new Date(i.publishedAt))}>{formatDate(i.publishedAt)}</time></> : null}
          </p>
        </div>
      </Link>
    </article>
  );
}

export function ExitGrid({ items }: { items: Card[] }) {
  return <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{items.map((i) => <ExitCard key={`${i.category}-${i.id}`} item={i} />)}</div>;
}
