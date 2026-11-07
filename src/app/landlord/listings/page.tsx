import { Eye, Heart, Megaphone, MessageSquare, Plus } from "lucide-react";
import Link from "next/link";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { CATEGORY_LABELS, type ListingCategory } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { imageUrls, listMyListings } from "@/server/services/listings";

export const metadata = { title: "Listings" };

export default async function LandlordListings() {
  const actor = await requirePageActor("landlord");
  const listings = await listMyListings(actor);
  const covers = await imageUrls(listings.map((l) => l.imageAssetIds[0]).filter((x): x is NonNullable<typeof x> => Boolean(x)), 320);
  return (
    <>
      <PageHeader title="Listings" description="Advertise vacant homes directly to renters. No fees for you or them." actions={<ButtonLink href="/landlord/listings/new"><Plus className="size-4" aria-hidden /> New listing</ButtonLink>} />
      {listings.length ? (
        <ul className="space-y-3">
          {listings.map((l) => (
            <li key={l._id.toString()}>
              <Link href={`/landlord/listings/${l._id}`} className="flex gap-4 rounded-2xl border border-cream-300 bg-white p-3 shadow-card hover:border-emerald-600">
                <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-cream-200">
                  {l.imageAssetIds[0] && covers.get(l.imageAssetIds[0].toString()) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={covers.get(l.imageAssetIds[0].toString())} alt="" className="size-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-bold text-ink-900">{l.title}</p>
                    {l.status === "rejected" ? <Badge tone="red">Changes needed</Badge> : <StatusBadge status={l.status} />}
                    {l.noAgencyFee ? <Badge tone="green">No agency fee</Badge> : null}
                    {l.flags.length && l.status !== "published" ? <Badge tone="amber">Under review</Badge> : null}
                  </div>
                  <p className="text-sm text-ink-600">{l.address.neighbourhood}, {l.address.city} · {CATEGORY_LABELS[l.category as ListingCategory]} · <span className="tabular">{formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")}/{l.pricing.rentPeriod === "annual" ? "yr" : l.pricing.rentPeriod === "monthly" ? "mo" : "night"}</span></p>
                  <p className="mt-1 flex flex-wrap gap-4 text-xs text-ink-500">
                    <span className="inline-flex items-center gap-1"><Eye className="size-3.5" aria-hidden /> {l.stats.views} views</span>
                    <span className="inline-flex items-center gap-1"><Heart className="size-3.5" aria-hidden /> {l.stats.saves} saves</span>
                    <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-hidden /> {l.stats.enquiries} enquiries</span>
                    <span>{l.imageAssetIds.length} photos</span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Megaphone className="size-6" />} title="No listings yet" description="Create a listing for a vacant home. Renters see every cost upfront and contact you inside Homebase." action={<ButtonLink href="/landlord/listings/new">Create a listing</ButtonLink>} />
      )}
    </>
  );
}
