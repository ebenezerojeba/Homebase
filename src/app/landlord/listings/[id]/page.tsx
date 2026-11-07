import Link from "next/link";
import { notFound } from "next/navigation";
import type { ListingFormValues } from "@/components/landlord/listing-form";
import { ListingForm } from "@/components/landlord/listing-form";
import { AuthorityUpload, ListingPhotos, ListingStateButton, SlotManager, SubmitListingDialog } from "@/components/landlord/listing-manager";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { VERIFICATION_LABELS } from "@/lib/marketplace";
import { AppError } from "@/lib/errors";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone } from "@/server/models";
import { getMyListing, imageUrls } from "@/server/services/listings";
import { landlordSlots } from "@/server/services/viewings";

export const metadata = { title: "Manage listing" };

const naira = (kobo: number | null | undefined) => (kobo == null ? "" : String(Math.round(kobo / 100)));

export default async function ManageListing({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor("landlord");
  const { id } = await params;
  let data: Awaited<ReturnType<typeof getMyListing>>;
  try {
    data = await getMyListing(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { listing: l, assets } = data;
  await connectDb();
  const [zones, imgs, plans, slots] = await Promise.all([
    CommuteZone.find({}).sort({ name: 1 }).select("name").lean(),
    imageUrls(l.imageAssetIds, 480),
    imageUrls(l.floorPlanAssetIds, 480),
    landlordSlots(actor, id),
  ]);
  const p = l.pricing;
  const initial: ListingFormValues = {
    listingType: l.listingType,
    relationship: l.representative?.relationship ?? "caretaker",
    ownerName: l.representative?.ownerName ?? "",
    title: l.title,
    description: l.description,
    category: l.category,
    state: l.address.state,
    city: l.address.city,
    lga: l.address.lga,
    neighbourhood: l.address.neighbourhood,
    line1: l.address.line1 ?? "",
    lat: l.location?.coordinates ? String(l.location.coordinates[1]) : "",
    lng: l.location?.coordinates ? String(l.location.coordinates[0]) : "",
    commuteZoneId: l.commuteZoneId?.toString() ?? "",
    bedrooms: String(l.bedrooms),
    bathrooms: String(l.bathrooms),
    furnishing: l.furnishing,
    accommodation: l.accommodation,
    facilities: [...l.facilities],
    rentPeriod: p.rentPeriod,
    rent: naira(p.rentKobo),
    upfrontMonths: String(p.upfrontMonths ?? 1),
    caution: naira(p.cautionDepositKobo || null),
    serviceCharge: naira(p.serviceChargeAnnualKobo || null),
    electricity: naira(p.electricityMonthlyKobo),
    water: naira(p.waterMonthlyKobo),
    agencyFee: naira(p.agencyFeeKobo || null),
    legalFee: naira(p.legalFeeKobo || null),
    otherCharges: p.otherCharges.map((c) => ({ label: c.label, amount: naira(c.amountKobo), recurrence: c.recurrence })),
    electricitySupply: l.utilitiesInfo?.electricity ?? "",
    electricityBand: l.utilitiesInfo?.electricityBand ?? "",
    waterSupply: l.utilitiesInfo?.water ?? "",
    roadAccess: l.utilitiesInfo?.roadAccess ?? "",
    utilityNotes: l.utilitiesInfo?.notes ?? "",
    availableFrom: new Date(l.availableFrom).toISOString().slice(0, 10),
    videoUrl: l.videoUrl ?? "",
    tourUrl: l.tourUrl ?? "",
  };
  const hasAuthority = assets.some((a) => a.kind === "listing_authority_document");
  const canSubmit = ["draft", "rejected", "paused"].includes(l.status);
  const v = VERIFICATION_LABELS[l.verification as keyof typeof VERIFICATION_LABELS];

  return (
    <>
      <PageHeader
        title={l.title}
        description={<span className="inline-flex flex-wrap items-center gap-2">{l.status === "rejected" ? <Badge tone="red">Changes needed</Badge> : <StatusBadge status={l.status} />} <Badge tone={l.verification === "unverified" ? "neutral" : "green"}>{v.label}</Badge></span>}
        back={<Link href="/landlord/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>}
        actions={
          <>
            {["published", "paused", "let", "pending_review"].includes(l.status) ? <Link href={`/homes/${id}`} className={buttonClass("outline")}>View public page</Link> : null}
            {canSubmit ? <SubmitListingDialog listingId={id} label={l.status === "paused" ? "Resume listing" : "Submit for publishing"} /> : null}
            {l.status === "published" ? <ListingStateButton listingId={id} action="pause" label="Pause" /> : null}
            {["published", "paused"].includes(l.status) ? <ListingStateButton listingId={id} action="mark_let" label="Mark as let" tone="secondary" confirm="Renters who saved it will be told it's no longer available." /> : null}
            <ListingStateButton listingId={id} action="remove" label="Delete" tone="danger" confirm="This removes the listing from Homebase. Inspections booked for it will need cancelling separately." />
          </>
        }
      />

      {l.status === "rejected" && l.moderation?.note ? <Alert tone="error" title="Our reviewers asked for changes" className="mb-6">{l.moderation.note}</Alert> : null}
      {l.status === "pending_review" ? <Alert tone="info" className="mb-6">We&apos;re reviewing this listing. You&apos;ll get a notification when it goes live. Identity-verified landlords publish instantly — <Link href="/landlord/verification" className="font-semibold underline">get verified</Link>.</Alert> : null}
      {canSubmit && l.imageAssetIds.length < 3 ? <Alert tone="warning" className="mb-6">Add at least 3 real photos before submitting.</Alert> : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-5">
        <Stat label="Views" value={l.stats.views} />
        <Stat label="Saves" value={l.stats.saves} />
        <Stat label="Enquiries" value={l.stats.enquiries} />
        <Stat label="Inspections" value={l.stats.viewings} />
        <Stat label="Applications" value={l.stats.applications} />
      </div>

      <div className="space-y-6">
        <Card id="photos">
          <CardHeader title="Photos and floor plans" description="The first photo is the cover. Photos used by another account's listing are flagged for review." />
          <CardBody>
            <ListingPhotos
              listingId={id}
              images={l.imageAssetIds.map((a) => ({ id: a.toString(), url: imgs.get(a.toString()) ?? `/api/assets/${a}` }))}
              floorPlans={l.floorPlanAssetIds.map((a) => ({ id: a.toString(), url: plans.get(a.toString()) ?? `/api/assets/${a}` }))}
              captions={l.imageCaptions}
            />
          </CardBody>
        </Card>
        {l.listingType === "authorised_representative" ? (
          <Card>
            <CardHeader title="Proof of authority" description="A letter from the owner authorising you to let this property. Required before publishing." />
            <CardBody><AuthorityUpload listingId={id} uploaded={hasAuthority} /></CardBody>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Inspection times" description="Renters book from these times. You confirm each booking; the exact address is shared only after you confirm." action={<Link href="/landlord/viewings" className="text-sm font-semibold text-emerald-700 hover:underline">All bookings</Link>} />
          <CardBody><SlotManager listingId={id} slots={slots.map((s) => ({ ...s, startsAt: new Date(s.startsAt).toISOString() }))} /></CardBody>
        </Card>
        <div>
          <h2 className="mb-3 text-lg font-semibold text-ink-900">Listing details</h2>
          <div className="max-w-3xl">
            <ListingForm id={id} initial={initial} zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} />
          </div>
        </div>
      </div>
    </>
  );
}
