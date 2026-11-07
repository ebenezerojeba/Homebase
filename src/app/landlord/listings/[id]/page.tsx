import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingForm } from "@/components/landlord/listing-form";
import { toFormValues } from "@/components/landlord/listing-form-values";
import { AuthorityUpload, ListingPhotos, ListingStateButton, SlotManager, SubmitListingDialog } from "@/components/landlord/listing-manager";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { CONFIRM_EVERY_DAYS, VERIFICATION_LABELS, confirmationAge, type VerificationLevel } from "@/lib/marketplace";
import { AppError } from "@/lib/errors";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone } from "@/server/models";
import { getMyListing, imageUrls } from "@/server/services/listings";
import { neighbourhoodsByLga } from "@/server/services/locations";
import { landlordSlots } from "@/server/services/viewings";

export const metadata = { title: "Manage listing" };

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
  const [zones, imgs, plans, slots, neighbourhoods] = await Promise.all([
    CommuteZone.find({}).sort({ name: 1 }).select("name").lean(),
    imageUrls(l.imageAssetIds, 480),
    imageUrls(l.floorPlanAssetIds, 480),
    landlordSlots(actor, id),
    neighbourhoodsByLga(),
  ]);
  const hasAuthority = assets.some((a) => a.kind === "listing_authority_document");
  const canSubmit = ["draft", "rejected", "paused"].includes(l.status);
  const v = VERIFICATION_LABELS[l.verification as VerificationLevel] ?? VERIFICATION_LABELS.unverified;
  const age = confirmationAge(l.lastConfirmedAt);
  const direct = l.listingType === "direct_landlord";

  return (
    <>
      <PageHeader
        title={l.title}
        description={<span className="inline-flex flex-wrap items-center gap-2">{l.status === "rejected" ? <Badge tone="red">Changes needed</Badge> : <StatusBadge status={l.status} />} <Badge tone={l.verification === "unverified" || l.verification === "pending" ? "neutral" : "green"}>{v.label}</Badge></span>}
        back={<Link href="/landlord/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>}
        actions={
          <>
            {["published", "paused", "let", "pending_review", "expired"].includes(l.status) ? <Link href={`/homes/${id}`} className={buttonClass("outline")}>View public page</Link> : null}
            {["published", "expired", "paused"].includes(l.status) ? <ListingStateButton listingId={id} action="confirm" label={l.status === "expired" ? "Still available: relist" : "Confirm still available"} tone="primary" /> : null}
            {canSubmit ? <SubmitListingDialog listingId={id} label={l.status === "paused" ? "Resume listing" : "Submit for publishing"} /> : null}
            {l.status === "published" ? <ListingStateButton listingId={id} action="pause" label="Pause" /> : null}
            {["published", "paused", "expired"].includes(l.status) ? <ListingStateButton listingId={id} action="mark_let" label="Mark as let" tone="secondary" confirm="Renters who saved it will be told it's no longer available." /> : null}
            <ListingStateButton listingId={id} action="remove" label="Delete" tone="danger" confirm="This removes the listing from Homebase. Inspections booked for it will need cancelling separately." />
          </>
        }
      />

      {l.status === "rejected" && l.moderation?.note ? <Alert tone="error" title="Our reviewers asked for changes" className="mb-6">{l.moderation.note}</Alert> : null}
      {l.status === "suspended" ? <Alert tone="error" title="Suspended while Homebase investigates" className="mb-6">{l.moderation?.note ?? "Contact support for details."}</Alert> : null}
      {l.status === "expired" ? <Alert tone="warning" title="Hidden from search" className="mb-6">You haven&apos;t confirmed this home is still available for {CONFIRM_EVERY_DAYS} days. If it is, and the price hasn&apos;t changed, tap “Still available: relist”. If the price changed, edit it below first.</Alert> : null}
      {l.status === "published" && age.stale ? <Alert tone="warning" className="mb-6">{age.label}. Please confirm it&apos;s still available at this price, or it will be hidden from search {CONFIRM_EVERY_DAYS} days after the last confirmation.</Alert> : null}
      {l.status === "pending_review" ? <Alert tone="info" className="mb-6">We&apos;re reviewing this listing. You&apos;ll get a notification when it goes live. Identity-verified landlords publish instantly — <Link href="/landlord/verification" className="font-semibold underline">get verified</Link>.</Alert> : null}
      {l.source && l.source.channel !== "landlord" && l.status === "draft" ? <Alert tone="info" className="mb-6">Homebase prepared this draft from information you or your representative provided. Check every detail and price, add genuine photos, then submit.</Alert> : null}
      {canSubmit && l.imageAssetIds.length < 3 ? <Alert tone="warning" className="mb-6">Add at least 3 genuine photos before submitting.</Alert> : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-5">
        <Stat label="Views" value={l.stats.views} />
        <Stat label="Saves" value={l.stats.saves} />
        <Stat label="Enquiries" value={l.stats.enquiries} />
        <Stat label="Inspections" value={l.stats.viewings} />
        <Stat label="Applications" value={l.stats.applications} />
      </div>

      <div className="space-y-6">
        <Card id="photos">
          <CardHeader title="Photos and floor plans" description="The first photo is the cover. Label each photo so renters can find the kitchen, bathroom and so on. Photos used by another account's listing are flagged for review." />
          <CardBody>
            <ListingPhotos
              listingId={id}
              images={l.imageAssetIds.map((a) => ({ id: a.toString(), url: imgs.get(a.toString()) ?? `/api/assets/${a}` }))}
              floorPlans={l.floorPlanAssetIds.map((a) => ({ id: a.toString(), url: plans.get(a.toString()) ?? `/api/assets/${a}` }))}
              captions={l.imageCaptions}
              tags={l.imageTags ?? []}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={direct ? "Proof of ownership (optional, recommended)" : "Proof of authority"}
            description={direct ? "Upload a document showing you own this property. When Homebase reviews it, your listing shows “Ownership evidence reviewed”." : "A letter from the owner authorising you to let this property. Required before publishing."}
          />
          <CardBody><AuthorityUpload listingId={id} uploaded={hasAuthority} direct={direct} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Inspection times" description="Renters book from these times. You confirm each booking; the exact address is shared only after you confirm." action={<Link href="/landlord/viewings" className="text-sm font-semibold text-emerald-700 hover:underline">All bookings</Link>} />
          <CardBody><SlotManager listingId={id} slots={slots.map((s) => ({ ...s, startsAt: new Date(s.startsAt).toISOString() }))} /></CardBody>
        </Card>
        <div>
          <h2 className="mb-3 text-lg font-semibold text-ink-900">Listing details</h2>
          <div className="max-w-3xl">
            <ListingForm id={id} initial={toFormValues(l)} zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} neighbourhoods={neighbourhoods} />
          </div>
        </div>
      </div>
    </>
  );
}
