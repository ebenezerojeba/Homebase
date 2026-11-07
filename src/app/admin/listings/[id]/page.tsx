import { BadgeCheck, CircleDashed } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminAction } from "@/components/admin/admin-action";
import { ListingCheckForm } from "@/components/admin/listing-check-form";
import { ListingForm } from "@/components/landlord/listing-form";
import { toFormValues } from "@/components/landlord/listing-form-values";
import { ListingPhotos } from "@/components/landlord/listing-manager";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { CHECK_LABELS, LISTING_CHECKS, VERIFICATION_LABELS, confirmationAge, type VerificationLevel } from "@/lib/marketplace";
import { formatDateTime } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone } from "@/server/models";
import { adminGetListing } from "@/server/services/listing-admin";
import { imageUrls } from "@/server/services/listings";
import { neighbourhoodsByLga } from "@/server/services/locations";
import { forbiddenUnless } from "../../permission";

export const metadata = { title: "Review listing", robots: { index: false } };

const SOURCE_LABELS: Record<string, string> = { landlord: "Submitted by the landlord", admin_entry: "Entered by Homebase staff", bulk_import: "Admin bulk import", partner_import: "Partner import" };
const METHOD_LABELS: Record<string, string> = { phone: "phone", whatsapp: "WhatsApp", in_person: "in person", email: "email", documents: "document review", site_visit: "site visit" };
const FLAG_LABELS: Record<string, string> = { duplicate_image: "Photo reused from another landlord's listing", many_reports: "Reported by several people", possible_duplicate: "Another account lists the same address" };

export default async function AdminListingPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const { id } = await params;
  let data: Awaited<ReturnType<typeof adminGetListing>>;
  try {
    data = await adminGetListing(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { listing: l, landlord, names, docs, trail, batch, images } = data;
  await connectDb();
  const [zones, plans, neighbourhoods] = await Promise.all([CommuteZone.find({}).sort({ name: 1 }).select("name").lean(), imageUrls(l.floorPlanAssetIds, 480), neighbourhoodsByLga()]);
  const canVerify = (actor.permissions ?? []).includes("verification");
  const url = `/api/admin/listings/${id}`;
  const age = confirmationAge(l.lastConfirmedAt);
  const featured = Boolean(l.featuredUntil && new Date(l.featuredUntil) > new Date());

  return (
    <>
      <PageHeader
        title={l.title}
        back={<Link href="/admin/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={l.status} />
            <Badge tone={l.verification === "property_verified" ? "green" : "neutral"}>{VERIFICATION_LABELS[l.verification as VerificationLevel]?.label ?? l.verification}</Badge>
            {featured ? <Badge tone="blue">Featured until {new Date(l.featuredUntil!).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</Badge> : null}
            <span className="text-xs text-ink-500">{age.label}{l.lastConfirmedBy === "homebase" ? " (by Homebase with the landlord)" : ""}</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {["published", "paused", "let", "expired", "pending_review"].includes(l.status) ? <Link href={`/homes/${id}`} target="_blank" className={buttonClass("outline", "sm")}>Public page</Link> : null}
            {l.status === "pending_review" ? <AdminAction url={url} body={{ action: "approve" }} label="Approve" variant="primary" /> : null}
            {["draft", "rejected"].includes(l.status) ? <AdminAction url={url} body={{ action: "publish" }} label="Publish" variant="primary" /> : null}
            {["draft", "pending_review"].includes(l.status) ? <AdminAction url={url} body={{ action: "reject" }} label="Request changes" noteLabel="What needs changing (sent to the landlord)" noteRequired /> : null}
            {l.status === "published" ? (featured ? <AdminAction url={url} body={{ action: "unfeature" }} label="Unfeature" /> : <AdminAction url={url} body={{ action: "feature", featureDays: 14 }} label="Feature 14 days" />) : null}
            {l.status === "suspended" ? <AdminAction url={url} body={{ action: "unsuspend" }} label="Restore" noteLabel="Why it's being restored" /> : !["removed"].includes(l.status) ? <AdminAction url={url} body={{ action: "suspend" }} label="Suspend" variant="danger" noteLabel="Reason (sent to the landlord)" noteRequired /> : null}
            {l.status !== "removed" ? <AdminAction url={url} body={{ action: "archive" }} label="Archive" noteLabel="Reason (sent to the landlord)" noteRequired /> : null}
            {l.flags.length ? <AdminAction url={url} body={{ action: "clear_flags" }} label="Clear flags" noteLabel="Why these flags are resolved" /> : null}
          </div>
        }
      />

      {l.flags.length ? <Alert tone="warning" title="Flags to investigate" className="mb-6">{l.flags.map((f) => FLAG_LABELS[f] ?? f).join(" · ")}</Alert> : null}
      {["draft", "rejected"].includes(l.status) && !l.checks?.contact?.at ? <Alert tone="info" className="mb-6">To publish this listing yourself, first record a landlord contact check and confirm the price and availability with them. Otherwise the landlord can add photos and submit it.</Alert> : null}
      {l.moderation?.note ? <p className="mb-6 rounded-xl bg-cream-100 px-4 py-3 text-sm text-ink-700"><strong>Last moderation note:</strong> {l.moderation.note}</p> : null}

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Verification checks" description="Each check is independent. “Verified” is shown only when all three are recorded." />
          <CardBody>
            <ul className="divide-y divide-cream-200">
              {LISTING_CHECKS.map((c) => {
                const rec = l.checks?.[c];
                return (
                  <li key={c} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex gap-3 text-sm">
                      {rec?.at ? <BadgeCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden /> : <CircleDashed className="mt-0.5 size-5 shrink-0 text-ink-300" aria-hidden />}
                      <div>
                        <p className="font-semibold text-ink-900">{CHECK_LABELS[c].title}</p>
                        {rec?.at ? (
                          <>
                            <p className="text-ink-600">{formatDateTime(rec.at)} by {names.get(rec.by.toString()) ?? "staff"} ({METHOD_LABELS[rec.method] ?? rec.method})</p>
                            {rec.note ? <p className="text-xs text-ink-500">{rec.note}</p> : null}
                          </>
                        ) : <p className="text-ink-500">Not done</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {c === "contact" || canVerify ? <ListingCheckForm listingId={id} check={c} title={CHECK_LABELS[c].title} done={Boolean(rec?.at)} /> : <span className="text-xs text-ink-500">Needs verification permission</span>}
                      {rec?.at && canVerify ? <AdminAction url={url} body={{ action: "revoke_check", check: c }} label="Withdraw" variant="ghost" noteLabel="Why this check no longer stands" noteRequired /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Landlord" />
            <CardBody className="space-y-1 text-sm">
              {landlord ? (
                <>
                  <p className="font-semibold text-ink-900">{landlord.name}</p>
                  <p className="text-ink-600">{landlord.email}{landlord.phone ? ` · ${landlord.phone}` : ""}</p>
                  <p className="text-xs text-ink-500">
                    {landlord.identityVerifiedAt ? "ID verified" : "ID not verified"} · email {landlord.emailVerifiedAt ? "confirmed" : "unconfirmed"} · phone {landlord.phoneVerifiedAt ? "confirmed" : "unconfirmed"}
                  </p>
                  {landlord.partner ? <p className="text-xs text-ink-600">Partner: {landlord.partner.company} ({landlord.partner.status})</p> : null}
                  <p className="text-xs text-ink-500">{l.listingType === "authorised_representative" ? `Representative (${l.representative?.relationship ?? "?"})${l.representative?.ownerName ? ` for ${l.representative.ownerName}` : ""}` : "Direct landlord"}</p>
                </>
              ) : <p className="text-ink-500">Account not found</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Source" />
            <CardBody className="space-y-1 text-sm text-ink-700">
              <p>{SOURCE_LABELS[l.source?.channel ?? "landlord"]}{l.source?.enteredBy ? ` · ${names.get(l.source.enteredBy.toString()) ?? ""}` : ""}</p>
              {batch ? <p className="text-xs text-ink-500">File: {batch.fileName} ({new Date(batch.createdAt).toLocaleDateString("en-NG")})</p> : null}
              {l.source?.note ? <p className="text-xs text-ink-600">{l.source.note}</p> : null}
              {l.source?.imageRefs?.length ? <p className="text-xs text-ink-500">Image references from the source: {l.source.imageRefs.join(", ")}</p> : null}
              <p className="text-xs text-ink-500">Created {formatDateTime(l.createdAt)}</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Ownership / authority documents" />
            <CardBody className="text-sm">
              {!canVerify ? <p className="text-ink-500">Needs the verification permission.</p> : docs.length ? (
                <ul className="space-y-1">{docs.map((d) => <li key={d._id.toString()}><a href={`/api/assets/${d._id}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 hover:underline">{d.displayName}</a> <span className="text-xs text-ink-500">{new Date(d.createdAt).toLocaleDateString("en-NG")}</span></li>)}</ul>
              ) : <p className="text-ink-500">None uploaded.</p>}
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="mb-6">
        <CardHeader title="Photos" description="Upload only genuine photos supplied by the landlord or taken at the property. Never use stock, competitor or AI-generated images." />
        <CardBody>
          <ListingPhotos
            listingId={id}
            endpoint={url}
            images={images.map((i) => ({ id: i.id, url: i.url }))}
            captions={images.map((i) => i.caption)}
            tags={images.map((i) => i.tag)}
            floorPlans={l.floorPlanAssetIds.map((a) => ({ id: a.toString(), url: plans.get(a.toString()) ?? `/api/assets/${a}` }))}
          />
        </CardBody>
      </Card>

      <div className="mb-6">
        <h2 className="mb-3 text-lg font-semibold text-ink-900">Edit listing</h2>
        <div className="max-w-3xl">
          <ListingForm id={id} mode="admin" initial={toFormValues(l)} zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} neighbourhoods={neighbourhoods} />
        </div>
      </div>

      <Card>
        <CardHeader title="Audit trail" description="Every change to this listing, newest first." />
        <CardBody>
          {trail.length ? (
            <ul className="divide-y divide-cream-200 text-sm">
              {trail.map((t) => (
                <li key={t.id} className="py-2">
                  <p><span className="font-mono text-xs text-ink-700">{t.action}</span> · {t.actor} · <span className="text-ink-500">{formatDateTime(t.at)}</span></p>
                  {t.metadata && Object.keys(t.metadata).length ? <p className="mt-0.5 break-all text-xs text-ink-500">{JSON.stringify(t.metadata)}</p> : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-500">No changes recorded yet.</p>}
        </CardBody>
      </Card>
    </>
  );
}
