import "server-only";
import mongoose, { type PipelineStage } from "mongoose";
import { z } from "zod";
import { addDays, isValidISODate, parseISODate, toISODate, todayInBusinessTz } from "@/lib/dates";
import { env } from "@/lib/env";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import {
  CATEGORY_PROFILE,
  CONFIRM_EVERY_DAYS,
  CONFIRM_REMINDER_DAYS,
  LISTING_CATEGORIES,
  LISTING_CHECKS,
  LISTING_FACILITIES,
  PHOTO_TAGS,
  categoryBedroomProblem,
  listingFingerprint,
  safeTourUrl,
  videoEmbedUrl,
} from "@/lib/marketplace";
import { isLagosLga } from "@/lib/lagos";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { LAUNCH_STATES, NOT_IN_LAUNCH_AREA, isLaunchState } from "@/lib/launch";
import { annualRentKobo, moveInBreakdown, monthlyUtilitiesKobo, qualifiesNoAgencyFee } from "@/lib/pricing";
import { affordabilityLabel } from "@/lib/true-cost";
import { isoDate, objectId, requiredText, shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { logger } from "@/lib/logger";
import {
  Asset,
  CommuteZone,
  Institution,
  Listing,
  ListingView,
  VerificationRequest,
  PropertyCommuteCache,
  SavedListing,
  User,
  UserCommuteProfile,
  ViewingBooking,
  type IListing,
} from "@/server/models";
import { storageProvider } from "@/server/providers/storage";
import type { Actor } from "@/server/auth/actor";
import { hmac } from "@/server/auth/crypto";
import { assertId } from "./access";
import { audit } from "./audit";
import { recomputeCacheForListing } from "./commute";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
type ListingDoc = IListing & { _id: mongoose.Types.ObjectId };

/* ============================== Input ============================== */

const naira = z.number().int().min(0).max(10_000_000_000);
const httpsUrl = z.string().trim().url().max(300).refine((u) => u.startsWith("https://"), "Use an https:// link");

export const listingInput = z
  .object({
    listingType: z.enum(["direct_landlord", "authorised_representative"]),
    representative: z
      .object({ relationship: z.enum(["agent", "caretaker", "property_manager", "family_member"]), ownerName: shortText(120).optional() })
      .optional(),
    title: requiredText(120, "Give the listing a title"),
    description: requiredText(5000, "Describe the property").pipe(z.string().min(40, "Describe the property in at least 40 characters")),
    category: z.enum(LISTING_CATEGORIES),
    address: z.object({
      state: z.enum(NIGERIAN_STATES).refine(isLaunchState, NOT_IN_LAUNCH_AREA),
      /** Optional: defaults to the LGA. */
      city: shortText(80).optional(),
      lga: requiredText(80, "Choose the LGA"),
      neighbourhood: requiredText(80, "Enter the neighbourhood"),
      line1: shortText(200).optional(),
    }),
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
    commuteZoneId: objectId.nullable().optional(),
    institutionIds: z.array(objectId).max(5).default([]),
    bedrooms: z.number().int().min(0).max(20),
    bathrooms: z.number().int().min(0).max(20),
    toilets: z.number().int().min(0).max(30).nullable().optional(),
    furnishing: z.enum(["unfurnished", "semi_furnished", "furnished"]),
    accommodation: z.enum(["private", "shared"]),
    facilities: z.array(z.enum(LISTING_FACILITIES)).max(LISTING_FACILITIES.length).default([]),
    pricing: z.object({
      rentPeriod: z.enum(["annual", "quarterly", "monthly", "nightly"]),
      rentNaira: naira.min(1, "Enter the rent"),
      negotiable: z.boolean().default(false),
      upfrontMonths: z.number().int().min(1).max(24).default(1),
      cautionDepositNaira: naira.default(0),
      serviceChargeAnnualNaira: naira.default(0),
      electricityMonthlyNaira: naira.nullable().optional(),
      waterMonthlyNaira: naira.nullable().optional(),
      agencyFeeNaira: naira.default(0),
      legalFeeNaira: naira.default(0),
      otherCharges: z
        .array(z.object({ label: requiredText(60), amountNaira: naira.min(1), recurrence: z.enum(["once", "annual", "monthly"]) }))
        .max(10)
        .default([]),
    }),
    utilitiesInfo: z
      .object({
        electricity: z.enum(["prepaid_meter", "postpaid_meter", "shared_meter", "estate_supply", "none"]).nullable().optional(),
        electricityBand: z.enum(["A", "B", "C", "D", "E"]).nullable().optional(),
        water: z.enum(["borehole", "public_mains", "well", "water_vendor", "none"]).nullable().optional(),
        roadAccess: z.enum(["tarred", "untarred", "seasonal"]).nullable().optional(),
        notes: shortText(500).optional(),
      })
      .default({}),
    availableFrom: isoDate,
    videoUrl: httpsUrl.nullable().optional().refine((u) => !u || videoEmbedUrl(u), "Use a YouTube or Vimeo link"),
    tourUrl: httpsUrl.nullable().optional().refine((u) => !u || safeTourUrl(u), "Use a Matterport, Kuula, Momento360, Giraffe360 or Roundme link"),
    imageCaptions: z.array(shortText(60)).max(30).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.listingType === "authorised_representative" && !v.representative) {
      ctx.addIssue({ code: "custom", path: ["representative"], message: "Say how you're authorised to advertise this property" });
    }
    if (v.listingType === "direct_landlord" && v.pricing.agencyFeeNaira > 0) {
      ctx.addIssue({ code: "custom", path: ["pricing", "agencyFeeNaira"], message: "Direct landlord listings can't charge an agency fee" });
    }
    if (v.address.state === "Lagos" && !isLagosLga(v.address.lga)) {
      ctx.addIssue({ code: "custom", path: ["address", "lga"], message: "Choose one of Lagos State's 20 LGAs" });
    }
    const bed = categoryBedroomProblem(v.category, v.bedrooms);
    if (bed) ctx.addIssue({ code: "custom", path: ["bedrooms"], message: bed });
    if (v.toilets != null && v.toilets < v.bathrooms && CATEGORY_PROFILE[v.category].residential) {
      // Every bathroom in Lagos listings normally includes a toilet; fewer toilets than bathrooms is almost always a typo.
      ctx.addIssue({ code: "custom", path: ["toilets"], message: "Toilets can't be fewer than bathrooms (count each bathroom's toilet)" });
    }
  });
export type ListingInput = z.infer<typeof listingInput>;

const k = (n: number | null | undefined) => (n == null ? null : n * 100);

/** Converts input (naira) to stored pricing (kobo) and recomputes the denormalised fields. */
async function derive(input: ListingInput, attested: boolean) {
  const pricing = {
    rentPeriod: input.pricing.rentPeriod,
    rentKobo: input.pricing.rentNaira * 100,
    negotiable: input.pricing.negotiable,
    upfrontMonths: input.pricing.upfrontMonths,
    cautionDepositKobo: input.pricing.cautionDepositNaira * 100,
    serviceChargeAnnualKobo: input.pricing.serviceChargeAnnualNaira * 100,
    electricityMonthlyKobo: k(input.pricing.electricityMonthlyNaira),
    waterMonthlyKobo: k(input.pricing.waterMonthlyNaira),
    agencyFeeKobo: input.pricing.agencyFeeNaira * 100,
    legalFeeKobo: input.pricing.legalFeeNaira * 100,
    otherCharges: input.pricing.otherCharges.map((c) => ({ label: c.label, amountKobo: c.amountNaira * 100, recurrence: c.recurrence })),
  };
  let zoneDefaults: { electricity?: number | null; water?: number | null } = {};
  if (input.commuteZoneId) {
    const zone = await CommuteZone.findById(input.commuteZoneId).lean();
    if (!zone) throw errors.validation("Unknown area", { commuteZoneId: ["Choose an area from the list"] });
    zoneDefaults = { electricity: k(zone.electricityDefaultMonthlyNaira), water: k(zone.waterDefaultMonthlyNaira) };
  }
  const utilities = monthlyUtilitiesKobo(pricing, zoneDefaults);
  // Nearby institutions: within 10 km of the map point, plus any the landlord picked.
  let institutionIds = input.institutionIds.map((i) => new ObjectId(i));
  if (input.location) {
    const near = await Institution.find({
      location: { $geoWithin: { $centerSphere: [[input.location.lng, input.location.lat], 10 / 6378.1] } },
    })
      .select("_id")
      .lean();
    institutionIds = [...new Map([...institutionIds, ...near.map((n) => n._id)].map((i) => [i.toString(), i])).values()];
  }
  return {
    pricing,
    annualRentKobo: annualRentKobo(pricing),
    moveInTotalKobo: moveInBreakdown(pricing).totalKobo,
    utilitiesMonthlyKobo: utilities.source === "none" && !pricing.serviceChargeAnnualKobo ? null : utilities.amountKobo,
    noAgencyFee: qualifiesNoAgencyFee({ listingType: input.listingType, agencyFeeKobo: pricing.agencyFeeKobo, chargesAttested: attested }),
    institutionIds,
  };
}

function docFromInput(input: ListingInput) {
  return {
    listingType: input.listingType,
    representative: input.listingType === "authorised_representative" ? input.representative : null,
    title: input.title,
    description: input.description,
    category: input.category,
    address: { ...input.address, city: input.address.city?.trim() || input.address.lga, line1: input.address.line1 || null },
    location: input.location ? { type: "Point" as const, coordinates: [input.location.lng, input.location.lat] as [number, number] } : null,
    commuteZoneId: input.commuteZoneId ?? null,
    bedrooms: input.bedrooms,
    bathrooms: input.bathrooms,
    toilets: input.toilets ?? null,
    furnishing: input.furnishing,
    accommodation: input.accommodation,
    facilities: input.facilities,
    utilitiesInfo: input.utilitiesInfo,
    fingerprint: listingFingerprint({ ...input.address, category: input.category, bedrooms: input.bedrooms }),
    availableFrom: parseISODate(input.availableFrom),
    videoUrl: input.videoUrl ?? null,
    tourUrl: input.tourUrl ?? null,
    imageCaptions: input.imageCaptions,
  };
}

function requireLandlord(actor: Actor) {
  if (actor.role !== "landlord") throw errors.forbidden("Only landlord accounts can list properties");
}

async function getOwnListing(actor: Actor, id: string): Promise<ListingDoc> {
  requireLandlord(actor);
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(id), landlordId: actor.userId, status: { $ne: "removed" } }).lean();
  if (!l) throw errors.notFound("Listing not found");
  return l as ListingDoc;
}

/* ============================== Landlord actions ============================== */

const LIVE_STATUSES: string[] = ["draft", "pending_review", "published", "paused", "expired", "suspended"];

/**
 * Duplicate rules: the same landlord can't list the same property twice while one is live; the same
 * property listed by a different account is allowed but flagged for moderators (possible copy or scam).
 */
export async function duplicateCheck(landlordId: string, fingerprint: string | null, excludeId?: string | null) {
  if (!fingerprint) return { own: null, other: false };
  const filter: Record<string, unknown> = { fingerprint, status: { $in: LIVE_STATUSES }, ...(excludeId ? { _id: { $ne: new ObjectId(excludeId) } } : {}) };
  const rows = await Listing.find(filter)
    .select("landlordId title")
    .limit(5)
    .lean();
  const own = rows.find((r) => r.landlordId.toString() === landlordId) ?? null;
  return { own: own ? { id: own._id.toString(), title: own.title } : null, other: rows.some((r) => r.landlordId.toString() !== landlordId) };
}

export type ListingSource = { channel: "landlord" | "admin_entry" | "bulk_import" | "partner_import"; enteredBy: string; importBatchId?: string | null; note?: string | null; imageRefs?: string[] };

/** Shared by the landlord form, admin entry and imports. Always creates a draft owned by `landlordId`. */
export async function createListingFor(actor: Actor, landlordId: string, input: ListingInput, source: ListingSource) {
  await connectDb();
  const doc = docFromInput(input);
  const dup = await duplicateCheck(landlordId, doc.fingerprint);
  if (dup.own) throw errors.conflict(`This property is already listed: “${dup.own.title}”. Edit that listing instead.`);
  const d = await derive(input, false);
  const l = await Listing.create({
    ...doc,
    ...d,
    landlordId,
    status: "draft",
    flags: dup.other ? ["possible_duplicate"] : [],
    source: { channel: source.channel, enteredBy: source.enteredBy, importBatchId: source.importBatchId ?? null, note: source.note ?? null, imageRefs: source.imageRefs ?? [] },
  });
  await audit(actor, "listing.created", "Listing", l._id.toString(), { channel: source.channel, forLandlord: landlordId === actor.userId ? null : landlordId });
  return l.toObject();
}

export async function createListing(actor: Actor, input: ListingInput) {
  requireLandlord(actor);
  return createListingFor(actor, actor.userId, input, { channel: "landlord", enteredBy: actor.userId });
}

/** Address/type changes on a published listing send it back for review (prevents bait-and-switch). */
export async function updateListing(actor: Actor, id: string, input: ListingInput) {
  const l = await getOwnListing(actor, id);
  if (l.status === "suspended") throw errors.conflict("This listing is suspended while Homebase investigates. Contact support.");
  return applyListingUpdate(actor, l, input, { reviewOnMaterialChange: true });
}

/** Shared by landlord and admin edits. Every change is audited with the fields that changed. */
export async function applyListingUpdate(actor: Actor, l: ListingDoc, input: ListingInput, opts: { reviewOnMaterialChange: boolean; note?: string | null }) {
  const d = await derive(input, Boolean(l.chargesAttestedAt));
  const doc = docFromInput(input);
  if (doc.fingerprint !== (l.fingerprint ?? null)) {
    const dup = await duplicateCheck(l.landlordId.toString(), doc.fingerprint, l._id.toString());
    if (dup.own) throw errors.conflict(`This property is already listed: “${dup.own.title}”.`);
  }
  const materialChange =
    l.listingType !== input.listingType ||
    l.category !== input.category ||
    l.address.lga !== input.address.lga ||
    l.address.neighbourhood !== input.address.neighbourhood ||
    (l.address.line1 ?? "") !== (input.address.line1 ?? "");
  const set: Record<string, unknown> = { ...doc, ...d };
  if (opts.reviewOnMaterialChange && l.status === "published" && materialChange) {
    set.status = "pending_review";
    set["moderation.submittedAt"] = new Date();
  }
  if (l.status === "rejected") set.status = "draft";
  // A landlord changing the price on a live listing is, by definition, confirming the current price.
  if (actor.role === "landlord" && d.pricing.rentKobo !== l.pricing.rentKobo && l.status === "published") {
    set.lastConfirmedAt = new Date();
    set.lastConfirmedBy = "landlord";
  }
  await Listing.updateOne({ _id: l._id }, { $set: set });
  const changed = changedFields(l, { ...doc, pricing: d.pricing });
  await audit(actor, actor.role === "admin" ? "admin.listing_edited" : "listing.updated", "Listing", l._id.toString(), {
    materialChange,
    changed,
    before: { rentKobo: l.pricing.rentKobo },
    after: { rentKobo: d.pricing.rentKobo },
    note: opts.note ?? null,
  });
  await recomputeCacheForListing(l._id.toString());
  return { status: (set.status as string | undefined) ?? l.status };
}

function changedFields(before: ListingDoc, after: Record<string, unknown>): string[] {
  const keys = ["title", "description", "category", "address", "location", "bedrooms", "bathrooms", "toilets", "furnishing", "accommodation", "facilities", "pricing", "utilitiesInfo", "availableFrom", "videoUrl", "tourUrl", "listingType"];
  const norm = (v: unknown) => JSON.stringify(v ?? null, (_k, x) => (x instanceof Date ? x.toISOString().slice(0, 10) : x));
  return keys.filter((k) => k in after && norm((before as unknown as Record<string, unknown>)[k]) !== norm(after[k]));
}

export const submitSchema = z.object({
  attestCharges: z.literal(true, { error: "Confirm the breakdown lists every charge a tenant pays" }),
  attestAuthority: z.literal(true, { error: "Confirm you own this property or are authorised to let it" }),
});

/**
 * Submit for publication. Identity-verified landlords publish immediately (still moderated after the fact);
 * everyone else goes to the review queue.
 */
export async function submitListing(actor: Actor, id: string) {
  const l = await getOwnListing(actor, id);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before publishing");
  if (!["draft", "rejected", "paused"].includes(l.status)) throw errors.conflict("This listing has already been submitted");
  if (l.imageAssetIds.length < 3 && l.status !== "paused") throw errors.validation("Add at least 3 real photos of the property before publishing");
  if (l.listingType === "authorised_representative") {
    const authority = await Asset.exists({ listingId: l._id, kind: "listing_authority_document", status: "active" });
    if (!authority) throw errors.validation("Upload proof that you're authorised to advertise this property (it stays private)");
  }
  const user = await User.findById(actor.userId).select("identityVerifiedAt").lean();
  const now = new Date();
  // Resuming a paused listing that was approved before doesn't need another review.
  const publishNow = Boolean(user?.identityVerifiedAt) || (l.status === "paused" && Boolean(l.publishedAt));
  const noAgencyFee = qualifiesNoAgencyFee({ listingType: l.listingType, agencyFeeKobo: l.pricing.agencyFeeKobo, chargesAttested: true });
  await Listing.updateOne(
    { _id: l._id },
    {
      $set: {
        chargesAttestedAt: now,
        // Submitting is the landlord confirming the price and that it's available.
        lastConfirmedAt: now,
        lastConfirmedBy: "landlord",
        noAgencyFee,
        status: publishNow ? "published" : "pending_review",
        "moderation.submittedAt": now,
        ...(publishNow ? { publishedAt: l.publishedAt ?? now } : {}),
      },
    },
  );
  await audit(actor, "listing.submitted", "Listing", l._id.toString(), { publishedImmediately: publishNow });
  if (publishNow) await recomputeCacheForListing(l._id.toString());
  return { status: publishNow ? "published" : "pending_review" };
}

/**
 * The landlord confirms the price and that the home is still available. Expired listings come straight back
 * (nothing about them changed); this is the only way an expired listing returns to search.
 */
export async function confirmListing(actor: Actor, id: string) {
  const l = await getOwnListing(actor, id);
  if (!["published", "expired", "paused"].includes(l.status)) throw errors.conflict("Only live, paused or expired listings can be confirmed");
  const now = new Date();
  const set: Record<string, unknown> = { lastConfirmedAt: now, lastConfirmedBy: "landlord" };
  if (l.status === "expired") set.status = l.publishedAt ? "published" : "pending_review";
  await Listing.updateOne({ _id: l._id }, { $set: set });
  await audit(actor, "listing.confirmed", "Listing", l._id.toString(), { from: l.status, to: set.status ?? l.status });
  if (set.status === "published") await recomputeCacheForListing(l._id.toString());
  return { status: (set.status as string | undefined) ?? l.status, lastConfirmedAt: now };
}

/**
 * Daily: remind landlords whose listing hasn't been confirmed for CONFIRM_REMINDER_DAYS, and take listings
 * out of search after CONFIRM_EVERY_DAYS. Nothing is deleted; the landlord confirms to bring it back.
 */
export async function scanListingFreshness(now = new Date()) {
  await connectDb();
  const remindBefore = new Date(now.getTime() - CONFIRM_REMINDER_DAYS * 86400_000);
  const expireBefore = new Date(now.getTime() - CONFIRM_EVERY_DAYS * 86400_000);
  const stale: Record<string, unknown> = { status: "published", $or: [{ lastConfirmedAt: { $lt: expireBefore } }, { lastConfirmedAt: null, publishedAt: { $lt: expireBefore } }] };
  const toExpire = await Listing.find(stale).select("_id landlordId title").limit(1000).lean();
  for (const l of toExpire) {
    const r = await Listing.updateOne({ _id: l._id, status: "published" }, { $set: { status: "expired" } });
    if (!r.modifiedCount) continue;
    await recomputeCacheForListing(l._id.toString());
    await audit({ userId: null, role: "system" }, "listing.expired", "Listing", l._id.toString(), { reason: "not_reconfirmed" });
    await notify({
      userId: l.landlordId.toString(),
      type: "listing_update",
      title: `Hidden from search: ${l.title}`,
      body: `You haven't confirmed this home is still available for ${CONFIRM_EVERY_DAYS} days, so renters can't see it. Confirm in one tap to bring it back.`,
      link: `/landlord/listings/${l._id}`,
      dedupeKey: `listing_expired:${l._id}:${toISODate(now)}`,
    });
  }
  const toRemind = await Listing.find({ status: "published", $or: [{ lastConfirmedAt: { $lt: remindBefore, $gte: expireBefore } }, { lastConfirmedAt: null, publishedAt: { $lt: remindBefore, $gte: expireBefore } }] })
    .select("_id landlordId title lastConfirmedAt publishedAt")
    .limit(1000)
    .lean();
  for (const l of toRemind) {
    const since = l.lastConfirmedAt ?? l.publishedAt!;
    await notify({
      userId: l.landlordId.toString(),
      type: "listing_update",
      title: `Still available? ${l.title}`,
      body: `Please confirm the price and availability. Listings not confirmed within ${CONFIRM_EVERY_DAYS} days are hidden from search.`,
      link: `/landlord/listings/${l._id}`,
      // One reminder per confirmation cycle.
      dedupeKey: `listing_confirm:${l._id}:${new Date(since).toISOString().slice(0, 10)}`,
    });
  }
  return { expired: toExpire.length, reminded: toRemind.length };
}

export async function setListingState(actor: Actor, id: string, action: "pause" | "mark_let" | "remove") {
  const l = await getOwnListing(actor, id);
  const next = action === "pause" ? "paused" : action === "mark_let" ? "let" : "removed";
  if (action === "pause" && l.status !== "published") throw errors.conflict("Only published listings can be paused");
  if (l.status === "suspended" && action !== "remove") throw errors.conflict("This listing is suspended while Homebase investigates");
  await Listing.updateOne({ _id: l._id }, { $set: { status: next, ...(next === "let" ? { letAt: new Date() } : {}) } });
  await recomputeCacheForListing(l._id.toString());
  await audit(actor, `listing.${action}`, "Listing", l._id.toString());
  if (next === "let" || next === "removed") {
    // Tell people who saved it, once.
    const savers = await SavedListing.find({ listingId: l._id }).select("userId").limit(500).lean();
    for (const s of savers) {
      await notify({
        userId: s.userId.toString(),
        type: "listing_availability",
        title: `No longer available: ${l.title}`,
        body: "A home you saved has been let or withdrawn. Similar homes are waiting in your saved searches.",
        link: "/homes",
        dedupeKey: `listing_gone:${l._id}:${s.userId}`,
      });
    }
  }
  return { status: next };
}

export const mediaInput = z.object({
  imageAssetIds: z.array(objectId).max(30),
  floorPlanAssetIds: z.array(objectId).max(10),
  imageCaptions: z.array(z.string().max(60)).max(30),
  imageTags: z.array(z.enum(PHOTO_TAGS)).max(30).optional(),
});

/** Attach uploaded photos/floor plans in a chosen order. Files must already belong to this listing. */
export async function setListingMedia(actor: Actor, id: string, input: z.infer<typeof mediaInput>) {
  const l = await getOwnListing(actor, id);
  await applyListingMedia(l, input);
}

export async function applyListingMedia(l: ListingDoc, input: z.infer<typeof mediaInput>) {
  const check = async (ids: string[], kind: "listing_image" | "listing_floor_plan") => {
    if (!ids.length) return [];
    const n = await Asset.countDocuments({ _id: { $in: ids }, listingId: l._id, kind, status: "active" });
    if (n !== new Set(ids).size) throw errors.validation("Some files are invalid. Please upload them again.");
    return ids.map((i) => new ObjectId(i));
  };
  const images = await check(input.imageAssetIds, "listing_image");
  const plans = await check(input.floorPlanAssetIds, "listing_floor_plan");
  const tags = images.map((_, i) => input.imageTags?.[i] ?? l.imageTags?.[l.imageAssetIds.findIndex((a) => a.equals(images[i]!))] ?? "other");
  await Listing.updateOne({ _id: l._id }, { $set: { imageAssetIds: images, floorPlanAssetIds: plans, imageCaptions: input.imageCaptions.slice(0, images.length), imageTags: tags } });
}

export async function listMyListings(actor: Actor) {
  requireLandlord(actor);
  await connectDb();
  return Listing.find({ landlordId: actor.userId, status: { $ne: "removed" } }).sort({ updatedAt: -1 }).lean();
}

export async function getMyListing(actor: Actor, id: string) {
  const l = await getOwnListing(actor, id);
  const assets = await Asset.find({ listingId: l._id, status: "active" }).select("kind displayName mimeType createdAt").lean();
  return { listing: l, assets };
}

/* ============================== Public views ============================== */

export interface ListingCard {
  id: string;
  title: string;
  category: string;
  listingType: string;
  location: { neighbourhood: string; city: string; lga: string; state: string };
  rentKobo: number;
  rentPeriod: string;
  annualRentKobo: number;
  moveInTotalKobo: number;
  bedrooms: number;
  bathrooms: number;
  toilets: number | null;
  furnishing: string;
  accommodation: string;
  facilities: string[];
  verification: string;
  noAgencyFee: boolean;
  negotiable: boolean;
  imageUrl: string | null;
  imageCount: number;
  publishedAt: string | null;
  updatedAt: string | null;
  lastConfirmedAt: string | null;
  availableFrom: string;
  featured: boolean;
  /** Approximate (~100 m) map point for the map view. */
  point: { lat: number; lng: number } | null;
  commute?: { typicalNaira: number; minNaira: number; maxNaira: number; oneWayMinutes: number; destination: string; trueCostTypicalNaira: number; affordability?: string | null } | null;
  saved?: boolean;
}

/** Public image URL (CDN when available) for an asset id. */
export async function imageUrls(assetIds: (mongoose.Types.ObjectId | string)[], width = 640): Promise<Map<string, string>> {
  if (!assetIds.length) return new Map();
  const assets = await Asset.find({ _id: { $in: assetIds }, status: "active" }).select("storageKey kind").lean();
  const storage = storageProvider();
  return new Map(assets.map((a) => [a._id.toString(), storage.publicImageUrl(a.storageKey, width) ?? `/api/assets/${a._id}?w=${width}`]));
}

async function toCards(rows: (ListingDoc & { commute?: { estimatedMonthlyCommuteTypicalNaira: number; estimatedMonthlyCommuteMinNaira: number; estimatedMonthlyCommuteMaxNaira: number; estimatedOneWayMinutes: number } | null; trueCostKobo?: number })[], ctx: { destinationName?: string | null; income?: number | null; savedIds?: Set<string> } = {}): Promise<ListingCard[]> {
  const urls = await imageUrls(rows.map((r) => r.imageAssetIds[0]).filter(Boolean) as mongoose.Types.ObjectId[]);
  return rows.map((r) => ({
    id: r._id.toString(),
    title: r.title,
    category: r.category,
    listingType: r.listingType,
    location: { neighbourhood: r.address.neighbourhood, city: r.address.city, lga: r.address.lga, state: r.address.state },
    rentKobo: r.pricing.rentKobo,
    rentPeriod: r.pricing.rentPeriod,
    annualRentKobo: r.annualRentKobo,
    moveInTotalKobo: r.moveInTotalKobo,
    bedrooms: r.bedrooms,
    bathrooms: r.bathrooms,
    toilets: r.toilets ?? null,
    furnishing: r.furnishing,
    accommodation: r.accommodation,
    facilities: r.facilities,
    verification: r.verification,
    noAgencyFee: r.noAgencyFee,
    negotiable: Boolean(r.pricing.negotiable),
    imageUrl: r.imageAssetIds[0] ? (urls.get(r.imageAssetIds[0].toString()) ?? null) : null,
    imageCount: r.imageAssetIds.length,
    publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
    lastConfirmedAt: r.lastConfirmedAt ? new Date(r.lastConfirmedAt).toISOString() : null,
    availableFrom: new Date(r.availableFrom).toISOString(),
    featured: Boolean(r.featuredUntil && new Date(r.featuredUntil) > new Date()),
    point: r.location?.coordinates ? { lat: Math.round(r.location.coordinates[1] * 1000) / 1000, lng: Math.round(r.location.coordinates[0] * 1000) / 1000 } : null,
    commute:
      r.commute && ctx.destinationName
        ? {
            typicalNaira: r.commute.estimatedMonthlyCommuteTypicalNaira,
            minNaira: r.commute.estimatedMonthlyCommuteMinNaira,
            maxNaira: r.commute.estimatedMonthlyCommuteMaxNaira,
            oneWayMinutes: r.commute.estimatedOneWayMinutes,
            destination: ctx.destinationName,
            trueCostTypicalNaira: Math.round((r.trueCostKobo ?? 0) / 100),
            affordability: ctx.income && ctx.income > 0 && r.trueCostKobo ? affordabilityLabel(r.trueCostKobo / 100 / ctx.income) : null,
          }
        : null,
    saved: ctx.savedIds?.has(r._id.toString()),
  }));
}

const csv = (s: string | undefined) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
const boolStr = z.enum(["true", "false", "1", "0"]).optional().transform((v) => v === "true" || v === "1");

export const searchQuery = z.object({
  q: z.string().trim().max(80).optional(),
  state: z.enum(NIGERIAN_STATES).optional(),
  city: z.string().trim().max(80).optional(),
  lga: z.string().trim().max(80).optional(),
  neighbourhood: z.string().trim().max(80).optional(),
  institution: z.string().trim().max(60).optional(),
  distance_km: z.coerce.number().min(0.5).max(50).optional(),
  min_price: z.coerce.number().int().min(0).optional(),
  max_price: z.coerce.number().int().min(0).optional(),
  bedrooms: z.coerce.number().int().min(0).max(10).optional(),
  bathrooms: z.coerce.number().int().min(0).max(10).optional(),
  furnishing: z.enum(["unfurnished", "semi_furnished", "furnished"]).optional(),
  accommodation: z.enum(["private", "shared"]).optional(),
  facilities: z.string().max(400).optional(),
  category: z.string().max(300).optional(),
  verified: boolStr,
  no_agency_fee: boolStr,
  available_now: boolStr,
  student_friendly: boolStr,
  listing_type: z.enum(["direct_landlord", "authorised_representative"]).optional(),
  sort: z.enum(["newest", "updated", "price_asc", "price_desc", "relevance", "true_cost"]).default("relevance"),
  view: z.enum(["list", "map"]).optional(),
  workplace_zone_id: objectId.optional(),
  max_true_cost_pct: z.coerce.number().int().min(5).max(100).optional(),
  max_commute_minutes: z.coerce.number().int().min(5).max(300).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  page_size: z.coerce.number().int().min(1).max(48).default(24),
});
export type SearchQuery = z.infer<typeof searchQuery>;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ci = (s: string) => ({ $regex: `^${escapeRe(s)}$`, $options: "i" });

/**
 * Marketplace search. Every existing filter still works on its own; the commute parameters are additive.
 * Income is never accepted in the query string: it's read server-side from the signed-in user's private
 * profile, used only for the ratio filter, and never returned.
 */
export async function searchListings(q: SearchQuery, actor: Actor | null): ReturnType<typeof runSearch> {
  try {
    return await runSearch(q, actor, true);
  } catch (e) {
    // Text index not built yet (fresh database before `npm run db:migrate`): degrade to a plain match
    // instead of failing the page.
    if (q.q && (e as { code?: number }).code === 27) {
      logger.warn("search_text_index_missing", {});
      return runSearch(q, actor, false);
    }
    throw e;
  }
}

async function runSearch(q: SearchQuery, actor: Actor | null, useTextIndex: boolean) {
  await connectDb();
  const match: Record<string, unknown> = { status: "published", "address.state": { $in: LAUNCH_STATES } };
  if (q.q && useTextIndex) match.$text = { $search: q.q };
  else if (q.q) {
    const re = { $regex: escapeRe(q.q), $options: "i" };
    match.$and = [{ $or: [{ title: re }, { description: re }, { "address.neighbourhood": re }, { "address.city": re }] }];
  }
  if (q.state) match["address.state"] = isLaunchState(q.state) ? q.state : "__none__";
  if (q.city) match["address.city"] = ci(q.city);
  if (q.lga) match["address.lga"] = ci(q.lga);
  if (q.neighbourhood) match["address.neighbourhood"] = { $regex: escapeRe(q.neighbourhood), $options: "i" };
  const categories = csv(q.category).filter((c) => (LISTING_CATEGORIES as readonly string[]).includes(c));
  if (categories.length) match.category = { $in: categories };
  const facilities = csv(q.facilities).filter((f) => (LISTING_FACILITIES as readonly string[]).includes(f));
  if (facilities.length) match.facilities = { $all: facilities };
  if (q.bedrooms != null) match.bedrooms = { $gte: q.bedrooms };
  if (q.bathrooms != null) match.bathrooms = { $gte: q.bathrooms };
  if (q.furnishing) match.furnishing = q.furnishing;
  if (q.accommodation) match.accommodation = q.accommodation;
  if (q.listing_type) match.listingType = q.listing_type;
  // "Verified" means every check is done; partial checks are shown on the listing but don't pass this filter.
  if (q.verified) match.verification = "property_verified";
  if (q.student_friendly) {
    match.$and = [...((match.$and as unknown[]) ?? []), { $or: [{ category: "student_hostel" }, { "institutionIds.0": { $exists: true } }] }];
  }
  if (q.no_agency_fee) match.noAgencyFee = true;
  if (q.available_now) match.availableFrom = { $lte: addDays(todayInBusinessTz(), 7) };
  if (q.min_price != null || q.max_price != null) {
    match.annualRentKobo = { ...(q.min_price != null ? { $gte: q.min_price * 100 } : {}), ...(q.max_price != null ? { $lte: q.max_price * 100 } : {}), $gt: 0 };
  }
  type Inst = { _id: mongoose.Types.ObjectId; name: string; location: { coordinates: [number, number] } };
  let institution: Inst | null = null;
  if (q.institution) {
    const found = (await Institution.findOne(/^[a-f0-9]{24}$/i.test(q.institution) ? { _id: q.institution } : { slug: q.institution }).lean()) as Inst | null;
    if (!found) return { items: [] as ListingCard[], total: 0, institution: null, workplace: null, incomeApplied: false };
    institution = found;
    if (q.distance_km) {
      // Explicit distance: only listings with a map point inside the radius.
      match.location = { $geoWithin: { $centerSphere: [found.location.coordinates, q.distance_km / 6378.1] } };
    } else {
      match.$or = [{ institutionIds: found._id }, { location: { $geoWithin: { $centerSphere: [found.location.coordinates, 5 / 6378.1] } } }];
    }
  }

  // Commute (additive).
  const profile = actor ? await UserCommuteProfile.findOne({ userId: actor.userId }).select("+monthlyIncomeNaira").lean() : null;
  const workplaceZoneId = q.workplace_zone_id ?? null;
  const workplace = workplaceZoneId ? await CommuteZone.findById(workplaceZoneId).select("name").lean() : null;
  if (workplaceZoneId && !workplace) throw errors.validation("Unknown workplace area");
  const income = profile?.monthlyIncomeNaira ?? null;
  const needsCommute = Boolean(workplace) && (q.sort === "true_cost" || q.max_true_cost_pct != null || q.max_commute_minutes != null);

  // Fast path for true-cost sorting: read the cache index in true-cost order, then load just one page of listings.
  if (workplace && q.sort === "true_cost") {
    const listingFiltered = Object.keys(match).length > 2 || q.state != null; // more than status + launch states
    const ids = listingFiltered ? await Listing.find(match).distinct("_id") : null;
    const cacheMatch: Record<string, unknown> = { workplaceZoneId: workplace._id, trueCostTypicalKobo: { $ne: null } };
    if (ids) cacheMatch.propertyId = { $in: ids };
    if (q.max_commute_minutes != null) cacheMatch.estimatedOneWayMinutes = { $lte: q.max_commute_minutes };
    if (q.max_true_cost_pct != null && income && income > 0) cacheMatch.trueCostTypicalKobo = { $ne: null, $lte: income * 100 * (q.max_true_cost_pct / 100) };
    const [rows, total] = await Promise.all([
      PropertyCommuteCache.find(cacheMatch)
        .sort({ trueCostTypicalKobo: 1, propertyId: 1 })
        .skip((q.page - 1) * q.page_size)
        .limit(q.page_size)
        .lean(),
      PropertyCommuteCache.countDocuments(cacheMatch),
    ]);
    const byId = new Map(((await Listing.find({ _id: { $in: rows.map((r) => r.propertyId) }, status: "published" }).lean()) as ListingDoc[]).map((l) => [l._id.toString(), l]));
    const ordered = rows.flatMap((r) => {
      const l = byId.get(r.propertyId.toString());
      return l ? [{ ...l, commute: r, trueCostKobo: r.trueCostTypicalKobo ?? undefined }] : [];
    });
    const savedIds = actor ? new Set((await SavedListing.find({ userId: actor.userId, listingId: { $in: ordered.map((i) => i._id) } }).select("listingId").lean()).map((s) => s.listingId.toString())) : undefined;
    return {
      items: await toCards(ordered, { destinationName: workplace.name, income, savedIds }),
      total,
      institution: institution ? { id: institution._id.toString(), name: institution.name } : null,
      workplace: { id: workplace._id.toString(), name: workplace.name },
      incomeApplied: Boolean(q.max_true_cost_pct != null && income),
    };
  }

  const pipeline: PipelineStage[] = [{ $match: match }];
  if (workplace) {
    pipeline.push(
      {
        // localField/foreignField uses the (propertyId, workplaceZoneId) index directly; the let/$expr form is far slower.
        $lookup: {
          from: "property_commute_cache",
          localField: "_id",
          foreignField: "propertyId",
          pipeline: [{ $match: { workplaceZoneId: workplace._id } }, { $limit: 1 }],
          as: "commute",
        },
      },
      { $set: { commute: { $first: "$commute" } } },
      {
        $set: {
          trueCostKobo: {
            $cond: [
              { $ifNull: ["$commute", false] },
              { $add: [{ $divide: ["$annualRentKobo", 12] }, { $ifNull: ["$utilitiesMonthlyKobo", 0] }, { $multiply: ["$commute.estimatedMonthlyCommuteTypicalNaira", 100] }] },
              null,
            ],
          },
        },
      },
    );
    // Missing fare data → excluded from true-cost filtered/sorted results (never guessed).
    if (needsCommute) pipeline.push({ $match: { commute: { $ne: null }, annualRentKobo: { $gt: 0 } } });
    if (q.max_commute_minutes != null) pipeline.push({ $match: { "commute.estimatedOneWayMinutes": { $lte: q.max_commute_minutes } } });
    if (q.max_true_cost_pct != null && income && income > 0) {
      pipeline.push({ $match: { trueCostKobo: { $lte: income * 100 * (q.max_true_cost_pct / 100) } } });
    }
  }
  const sort: Record<string, 1 | -1 | { $meta: "textScore" }> =
    q.sort === "newest"
      ? { publishedAt: -1, _id: -1 }
      : q.sort === "updated"
        ? { updatedAt: -1, _id: -1 }
        : q.sort === "price_asc"
        ? { annualRentKobo: 1, _id: 1 }
        : q.sort === "price_desc"
          ? { annualRentKobo: -1, _id: -1 }
            : q.sort === "true_cost" && workplace
              ? { trueCostKobo: 1, _id: 1 }
              : q.q && useTextIndex
                ? { score: { $meta: "textScore" }, publishedAt: -1 }
                : { verificationRank: -1, publishedAt: -1, _id: -1 };
  if (!(q.q && useTextIndex) && q.sort === "relevance") {
    pipeline.push({ $set: { verificationRank: { $indexOfArray: [["unverified", "pending", "contact_verified", "documents_reviewed", "inspected", "property_verified"], "$verification"] } } });
  }
  if (q.q && useTextIndex && sort.score) pipeline.push({ $set: { score: { $meta: "textScore" } } }, { $sort: { score: -1, publishedAt: -1 } });
  else pipeline.push({ $sort: sort as Record<string, 1 | -1> });
  pipeline.push({ $facet: { items: [{ $skip: (q.page - 1) * q.page_size }, { $limit: q.page_size }], total: [{ $count: "n" }] } });

  const [res] = await Listing.aggregate<{ items: Parameters<typeof toCards>[0]; total: { n: number }[] }>(pipeline);
  const savedIds = actor
    ? new Set((await SavedListing.find({ userId: actor.userId, listingId: { $in: res!.items.map((i) => i._id) } }).select("listingId").lean()).map((s) => s.listingId.toString()))
    : undefined;
  const items = await toCards(res!.items, { destinationName: workplace?.name ?? null, income, savedIds });
  return {
    items,
    total: res!.total[0]?.n ?? 0,
    institution: institution ? { id: institution._id.toString(), name: institution.name } : null,
    workplace: workplace ? { id: workplace._id.toString(), name: workplace.name } : null,
    incomeApplied: Boolean(q.max_true_cost_pct != null && income),
  };
}

/** Public listing detail. Street address and exact pin only for the owner or seekers with a confirmed inspection. */
export async function getPublicListing(id: string, actor: Actor | null) {
  await connectDb();
  const l = (await Listing.findOne({ _id: assertId(id) }).lean()) as ListingDoc | null;
  if (!l) throw errors.notFound("Listing not found");
  const isOwner = actor?.userId === l.landlordId.toString();
  const isAdmin = actor?.role === "admin";
  if (!["published", "let", "paused", "expired"].includes(l.status) && !isOwner && !isAdmin) throw errors.notFound("Listing not found");
  const confirmedViewing = actor
    ? Boolean(await ViewingBooking.exists({ listingId: l._id, seekerId: actor.userId, status: { $in: ["confirmed", "completed"] } }))
    : false;
  const showExact = isOwner || isAdmin || confirmedViewing;
  const [landlord, landlordListings, urls, plans, institutions, zone, saved] = await Promise.all([
    User.findById(l.landlordId).select("name createdAt identityVerifiedAt emailVerifiedAt phoneVerifiedAt partner").lean(),
    Listing.countDocuments({ landlordId: l.landlordId, status: "published" }),
    imageUrls(l.imageAssetIds, 1600),
    imageUrls(l.floorPlanAssetIds, 1600),
    Institution.find({ _id: { $in: l.institutionIds } }).select("name shortName slug location").lean(),
    l.commuteZoneId ? CommuteZone.findById(l.commuteZoneId).select("name").lean() : null,
    actor ? SavedListing.exists({ userId: actor.userId, listingId: l._id }) : null,
  ]);
  const coords = l.location?.coordinates;
  const point = coords ? (showExact ? { lat: coords[1], lng: coords[0] } : { lat: Math.round(coords[1] * 1000) / 1000, lng: Math.round(coords[0] * 1000) / 1000 }) : null;
  return {
    listing: {
      id: l._id.toString(),
      status: l.status,
      title: l.title,
      description: l.description,
      category: l.category,
      listingType: l.listingType,
      representative: l.listingType === "authorised_representative" ? { relationship: l.representative?.relationship ?? null } : null,
      address: { ...l.address, line1: showExact ? l.address.line1 : null },
      addressHidden: !showExact && Boolean(l.address.line1),
      point,
      pointApproximate: !showExact,
      bedrooms: l.bedrooms,
      bathrooms: l.bathrooms,
      toilets: l.toilets ?? null,
      furnishing: l.furnishing,
      accommodation: l.accommodation,
      facilities: l.facilities,
      pricing: l.pricing,
      lastConfirmedAt: l.lastConfirmedAt ?? null,
      lastConfirmedBy: l.lastConfirmedBy ?? null,
      featured: Boolean(l.featuredUntil && new Date(l.featuredUntil) > new Date()),
      // What Homebase checked and when. Staff identities and notes stay internal.
      checks: LISTING_CHECKS.map((c) => ({ check: c, at: l.checks?.[c]?.at ?? null, method: l.checks?.[c]?.method ?? null })),
      breakdown: moveInBreakdown(l.pricing),
      utilitiesMonthlyKobo: l.utilitiesMonthlyKobo ?? null,
      noAgencyFee: l.noAgencyFee,
      utilitiesInfo: l.utilitiesInfo,
      availableFrom: l.availableFrom,
      images: l.imageAssetIds.map((a, i) => ({ id: a.toString(), url: urls.get(a.toString()) ?? `/api/assets/${a}`, caption: l.imageCaptions[i] ?? null, tag: l.imageTags?.[i] ?? "other" })).filter((x) => x.url),
      floorPlans: l.floorPlanAssetIds.map((a) => ({ id: a.toString(), url: plans.get(a.toString()) ?? `/api/assets/${a}` })),
      videoEmbed: videoEmbedUrl(l.videoUrl),
      tourUrl: safeTourUrl(l.tourUrl),
      verification: l.verification,
      flags: isOwner || isAdmin ? l.flags : [],
      publishedAt: l.publishedAt,
      updatedAt: l.updatedAt,
      commuteZone: zone ? { id: zone._id.toString(), name: zone.name } : null,
      institutions: institutions.map((i) => ({ id: i._id.toString(), name: i.name, shortName: i.shortName, slug: i.slug, lat: i.location.coordinates[1], lng: i.location.coordinates[0] })),
      stats: isOwner ? l.stats : null,
    },
    landlord: landlord
      ? {
          id: landlord._id.toString(),
          // First name only on public pages; no email or phone is ever shown.
          displayName: landlord.name.split(" ")[0],
          memberSince: landlord.createdAt,
          identityVerified: Boolean(landlord.identityVerifiedAt),
          emailVerified: Boolean(landlord.emailVerifiedAt),
          phoneVerified: Boolean(landlord.phoneVerifiedAt),
          activeListings: landlordListings,
          // Approved partners are shown by company name (a business identity, not a private person).
          partner: landlord.partner?.status === "approved" ? { company: landlord.partner.company, kind: landlord.partner.kind } : null,
        }
      : null,
    viewer: { isOwner, saved: Boolean(saved), confirmedViewing },
  };
}

/** Unique daily views (per user, or per hashed IP for visitors). */
export async function recordListingView(listingId: string, actor: Actor | null, ip: string | null) {
  await connectDb();
  const viewerKey = actor ? `u:${actor.userId}` : `ip:${hmac(env().APP_SECRET, `view:${ip ?? "unknown"}`).slice(0, 32)}`;
  const day = toISODate(todayInBusinessTz());
  try {
    await ListingView.create({ listingId, viewerKey, userId: actor?.userId ?? null, day, viewedAt: new Date() });
    await Listing.updateOne({ _id: listingId, landlordId: { $ne: actor ? new ObjectId(actor.userId) : null } }, { $inc: { "stats.views": 1 } });
  } catch (e) {
    if (!isDuplicateKeyError(e)) throw e;
    if (actor) await ListingView.updateOne({ listingId, viewerKey, day }, { $set: { viewedAt: new Date() } });
  }
}

export async function toggleSave(actor: Actor, listingId: string, save: boolean) {
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(listingId), status: { $in: ["published", "paused", "let"] } }).select("_id").lean();
  if (!l) throw errors.notFound("Listing not found");
  if (save) {
    try {
      await SavedListing.create({ userId: actor.userId, listingId: l._id });
      await Listing.updateOne({ _id: l._id }, { $inc: { "stats.saves": 1 } });
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e;
    }
  } else {
    const r = await SavedListing.deleteOne({ userId: actor.userId, listingId: l._id });
    if (r.deletedCount) await Listing.updateOne({ _id: l._id, "stats.saves": { $gt: 0 } }, { $inc: { "stats.saves": -1 } });
  }
  return { saved: save };
}

export async function listSaved(actor: Actor, opts: { workplaceZoneId?: string | null } = {}) {
  await connectDb();
  const saved = await SavedListing.find({ userId: actor.userId }).sort({ createdAt: -1 }).limit(100).lean();
  const ids = saved.map((s) => s.listingId);
  const listings = (await Listing.find({ _id: { $in: ids } }).lean()) as ListingDoc[];
  const order = new Map(ids.map((id, i) => [id.toString(), i]));
  listings.sort((a, b) => order.get(a._id.toString())! - order.get(b._id.toString())!);
  if (!opts.workplaceZoneId) return toCards(listings, { savedIds: new Set(ids.map(String)) });
  const zone = await CommuteZone.findById(opts.workplaceZoneId).select("name").lean();
  const caches = await PropertyCommuteCache.find({ propertyId: { $in: ids }, workplaceZoneId: opts.workplaceZoneId }).lean();
  const byId = new Map(caches.map((c) => [c.propertyId.toString(), c]));
  const income = (await UserCommuteProfile.findOne({ userId: actor.userId }).select("+monthlyIncomeNaira").lean())?.monthlyIncomeNaira ?? null;
  const rows = listings.map((l) => {
    const c = byId.get(l._id.toString());
    return { ...l, commute: c ?? null, trueCostKobo: c && l.annualRentKobo > 0 ? l.annualRentKobo / 12 + (l.utilitiesMonthlyKobo ?? 0) + c.estimatedMonthlyCommuteTypicalNaira * 100 : undefined };
  });
  // Rank by true monthly cost; listings without route data go last.
  rows.sort((a, b) => (a.trueCostKobo ?? Infinity) - (b.trueCostKobo ?? Infinity));
  return toCards(rows, { destinationName: zone?.name ?? null, income, savedIds: new Set(ids.map(String)) });
}

export async function recentlyViewed(actor: Actor) {
  await connectDb();
  const views = await ListingView.find({ userId: actor.userId }).sort({ viewedAt: -1 }).limit(40).select("listingId").lean();
  const ids = [...new Map(views.map((v) => [v.listingId.toString(), v.listingId])).values()].slice(0, 12);
  const listings = (await Listing.find({ _id: { $in: ids }, status: "published" }).lean()) as ListingDoc[];
  const order = new Map(ids.map((id, i) => [id.toString(), i]));
  listings.sort((a, b) => order.get(a._id.toString())! - order.get(b._id.toString())!);
  return toCards(listings);
}

export async function compareListings(ids: string[]) {
  await connectDb();
  const valid = ids.filter((i) => /^[a-f0-9]{24}$/i.test(i)).slice(0, 4);
  const listings = (await Listing.find({ _id: { $in: valid }, status: { $in: ["published", "let", "paused"] } }).lean()) as ListingDoc[];
  const cards = await toCards(listings);
  return listings.map((l, i) => ({ card: cards[i]!, breakdown: moveInBreakdown(l.pricing), utilitiesMonthlyKobo: l.utilitiesMonthlyKobo ?? null, serviceChargeAnnualKobo: l.pricing.serviceChargeAnnualKobo }));
}

/** Up to 4 live listings in the same LGA with a similar price and size. */
export async function similarListings(id: string, actor: Actor | null) {
  await connectDb();
  const l = (await Listing.findById(assertId(id)).select("address category bedrooms annualRentKobo").lean()) as ListingDoc | null;
  if (!l) return [];
  const price = l.annualRentKobo > 0 ? { annualRentKobo: { $gte: Math.round(l.annualRentKobo * 0.65), $lte: Math.round(l.annualRentKobo * 1.35) } } : {};
  const base: Record<string, unknown> = { _id: { $ne: l._id }, status: "published", "address.state": { $in: LAUNCH_STATES }, ...price };
  let rows = (await Listing.find({ ...base, "address.lga": l.address.lga, $or: [{ category: l.category }, { bedrooms: l.bedrooms }] }).sort({ publishedAt: -1 }).limit(4).lean()) as ListingDoc[];
  if (rows.length < 4) {
    const more = (await Listing.find({ ...base, _id: { $nin: [l._id, ...rows.map((r) => r._id)] }, category: l.category }).sort({ publishedAt: -1 }).limit(4 - rows.length).lean()) as ListingDoc[];
    rows = [...rows, ...more];
  }
  const savedIds = actor ? new Set((await SavedListing.find({ userId: actor.userId, listingId: { $in: rows.map((r) => r._id) } }).select("listingId").lean()).map((s) => s.listingId.toString())) : undefined;
  return toCards(rows, { savedIds });
}

/**
 * Homepage sections, each filled only from genuine published listings. A section with no records is
 * returned empty and the page hides it.
 */
export async function homepageSections(actor: Actor | null) {
  await connectDb();
  const live: Record<string, unknown> = { status: "published", "address.state": { $in: LAUNCH_STATES } };
  const now = new Date();
  const q = (filter: Record<string, unknown>, sort: Record<string, 1 | -1>, limit = 6) => Listing.find({ ...live, ...filter }).sort(sort).limit(limit).lean() as Promise<ListingDoc[]>;
  const [featured, recent, verified, affordable, student, shared, areas, total] = await Promise.all([
    q({ featuredUntil: { $gt: now } }, { featuredUntil: -1 }),
    q({}, { publishedAt: -1, _id: -1 }),
    q({ verification: "property_verified" }, { publishedAt: -1 }),
    q({ annualRentKobo: { $gt: 0 }, "pricing.rentPeriod": { $ne: "nightly" } }, { annualRentKobo: 1, _id: 1 }),
    q({ $or: [{ category: "student_hostel" }, { "institutionIds.0": { $exists: true } }] }, { publishedAt: -1 }),
    q({ $or: [{ accommodation: "shared" }, { category: { $in: ["shared_apartment", "co_living"] } }] }, { publishedAt: -1 }),
    Listing.aggregate<{ _id: { lga: string; neighbourhood: string }; n: number }>([
      { $match: live },
      { $group: { _id: { lga: "$address.lga", neighbourhood: "$address.neighbourhood" }, n: { $sum: 1 } } },
      { $sort: { n: -1, "_id.neighbourhood": 1 } },
      { $limit: 12 },
    ]),
    Listing.countDocuments(live),
  ]);
  const all = [featured, recent, verified, affordable, student, shared].flat();
  const savedIds = actor ? new Set((await SavedListing.find({ userId: actor.userId, listingId: { $in: all.map((r) => r._id) } }).select("listingId").lean()).map((s) => s.listingId.toString())) : undefined;
  const cards = async (rows: ListingDoc[]) => toCards(rows, { savedIds });
  return {
    total,
    featured: await cards(featured),
    recent: await cards(recent),
    verified: await cards(verified),
    affordable: await cards(affordable),
    student: await cards(student),
    shared: await cards(shared),
    areas: areas.map((a) => ({ lga: a._id.lga, neighbourhood: a._id.neighbourhood, count: a.n })),
  };
}

/** True when a verification request is waiting for this listing (used when deriving the level). */
export async function hasPendingListingRequest(listingId: mongoose.Types.ObjectId | string) {
  return Boolean(await VerificationRequest.exists({ listingId, status: { $in: ["pending", "more_info"] } }));
}

export function parseAvailable(s: string | undefined) {
  return s && isValidISODate(s) ? s : undefined;
}
