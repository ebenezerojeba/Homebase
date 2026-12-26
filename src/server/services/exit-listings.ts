import "server-only";
import mongoose, { type ClientSession, type PipelineStage } from "mongoose";
import { z } from "zod";
import { addDays, parseISODate, toISODate, todayInBusinessTz } from "@/lib/dates";
import { env } from "@/lib/env";
import { AppError, errors } from "@/lib/errors";
import {
  AGENCY_FEE_PARTIES,
  EXIT_CATEGORIES,
  EXIT_LISTING_TYPES,
  EXIT_MAX_OPEN_LISTINGS,
  EXIT_MAX_VIDEOS,
  EXIT_PUBLIC_STATUSES,
  EXIT_ROOM_TYPES,
  ROOMMATE_PREFERENCES,
  SHARED_SPACES,
  acceptsEnquiries,
  asksForPayment,
  canTransition,
  discriminatoryWording,
  exitAnnualRentKobo,
  exitCostBreakdown,
  exitExpiry,
  feeStatements,
  isAgencyFree,
  isApprovedStatus,
  isInspectable,
  isPublicStatus,
  type ApprovalLevel,
  type ExitCategory,
  type ExitParty,
  type ExitPricing,
  type ExitStatus,
} from "@/lib/exit-connect";
import { isLagosLga } from "@/lib/lagos";
import { LAUNCH_STATES, NOT_IN_LAUNCH_AREA, isLaunchState } from "@/lib/launch";
import { LISTING_CATEGORIES, LISTING_FACILITIES, listingFingerprint, videoEmbedUrl } from "@/lib/marketplace";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { isoDate, objectId, requiredText, shortText } from "@/lib/validation";
import type { Actor } from "@/server/auth/actor";
import { hmac } from "@/server/auth/crypto";
import { rateLimit } from "@/server/auth/rate-limit";
import { connectDb } from "@/server/db";
import { Conversation, ExitEnquiry, ExitInspection, ExitListing, LandlordApproval, Listing, Property, Tenancy, User, type IExitListing } from "@/server/models";
import { assertId } from "./access";
import { audit } from "./audit";
import { imageUrls } from "./listings";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
export type ExitDoc = IExitListing & { _id: mongoose.Types.ObjectId };

/* ============================== Input ============================== */

const naira = z.number().int().min(0).max(10_000_000_000);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 10:00");
/** Free text that must not exclude people by ethnicity, religion, disability or family status. */
const fairText = (max: number) =>
  shortText(max).refine((t) => !discriminatoryWording(t), "Please remove wording that chooses people by tribe, religion, disability or family status");

export const exitListingInput = z
  .object({
    type: z.enum(EXIT_LISTING_TYPES),
    /** Optional: start from a tenancy already on Homebase. */
    tenancyId: objectId.optional(),
    category: z.enum(LISTING_CATEGORIES),
    title: requiredText(120, "Give the listing a title").pipe(fairText(120)),
    description: requiredText(5000, "Describe the home").pipe(fairText(5000)).pipe(z.string().min(40, "Describe the home in at least 40 characters")),
    address: z.object({
      state: z.enum(NIGERIAN_STATES).default("Lagos").refine(isLaunchState, NOT_IN_LAUNCH_AREA),
      lga: requiredText(80, "Choose the LGA"),
      neighbourhood: requiredText(80, "Enter the neighbourhood"),
      line1: requiredText(200, "Enter the street address. It stays private."),
    }),
    bedrooms: z.number().int().min(0).max(20),
    bathrooms: z.number().int().min(0).max(20),
    furnishing: z.enum(["unfurnished", "semi_furnished", "furnished"]).default("unfurnished"),
    amenities: z.array(z.enum(LISTING_FACILITIES)).max(40).default([]),
    neighbourhoodNotes: fairText(1500).optional(),
    pricing: z.object({
      rentNaira: naira.min(1, "Enter the rent"),
      rentPeriod: z.enum(["annual", "monthly"]),
      agencyFeeNaira: naira.default(0),
      agreementFeeNaira: naira.default(0),
      legalFeeNaira: naira.default(0),
      cautionFeeNaira: naira.default(0),
      serviceChargeNaira: naira.default(0),
      otherCharges: z.array(z.object({ label: requiredText(60, "Name this charge"), amountNaira: naira.min(1, "Enter an amount") })).max(10).default([]),
      agencyFeeParty: z.enum(AGENCY_FEE_PARTIES).default("none"),
      noAgencyFeeConfirmed: z.boolean().default(false),
      thirdPartyName: shortText(120).optional(),
    }),
    moveOutDate: isoDate,
    availableFrom: isoDate.optional(),
    room: z
      .object({
        roomType: z.enum(EXIT_ROOM_TYPES),
        currentOccupants: z.number().int().min(1).max(20),
        maxOccupants: z.number().int().min(1).max(20),
        sharedSpaces: z.array(z.enum(SHARED_SPACES)).max(12).default([]),
        houseRules: z.array(fairText(120).pipe(z.string().min(2))).max(15).default([]),
        preferences: z.array(z.enum(ROOMMATE_PREFERENCES)).max(10).default([]),
      })
      .optional(),
    reasonForLeaving: shortText(500).optional(),
    landlordInformed: z.boolean().default(false),
    videoUrls: z.array(z.string().trim().max(300).refine((u) => videoEmbedUrl(u) !== null, "Use a YouTube or Vimeo link")).max(EXIT_MAX_VIDEOS).default([]),
    inspectionWindows: z.array(z.object({ day: z.number().int().min(0).max(6), from: clock, to: clock }).refine((w) => w.to > w.from, "End time must be after the start time")).max(14).default([]),
  })
  .superRefine((v, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    if (v.address.state === "Lagos" && !isLagosLga(v.address.lga)) issue(["address", "lga"], "Choose one of Lagos's 20 LGAs");
    if (v.type === "room_replacement" && !v.room) issue(["room"], "Add the room details");
    if (v.type === "upcoming_vacancy" && v.room) issue(["room"], "Room details are only for room replacements");
    if (v.room && v.room.maxOccupants < v.room.currentOccupants) issue(["room", "maxOccupants"], "Must be at least the number living there now");
    const today = todayInBusinessTz();
    const out = parseISODate(v.moveOutDate);
    if (out < addDays(today, -60)) issue(["moveOutDate"], "This date has passed");
    if (out > addDays(today, 365)) issue(["moveOutDate"], "List a home up to a year ahead");
    if (v.availableFrom && parseISODate(v.availableFrom) < out) issue(["availableFrom"], "It can't be available before you move out");
    const p = v.pricing;
    if (p.agencyFeeNaira > 0 && p.agencyFeeParty === "none") issue(["pricing", "agencyFeeParty"], "Say who receives the agency fee");
    if (p.agencyFeeNaira > 0 && p.noAgencyFeeConfirmed) issue(["pricing", "noAgencyFeeConfirmed"], "You entered an agency fee, so this can't be confirmed as agency-free");
    if (p.agencyFeeNaira === 0 && p.agencyFeeParty !== "none") issue(["pricing", "agencyFeeNaira"], "Enter the agency fee");
    if (p.agencyFeeParty === "third_party" && !p.thirdPartyName) issue(["pricing", "thirdPartyName"], "Name the person or company charging the fee");
  });
export type ExitListingInput = z.infer<typeof exitListingInput>;

const K = (n: number) => n * 100;

function docFrom(input: ExitListingInput) {
  const p = input.pricing;
  const pricing: ExitPricing = {
    rentKobo: K(p.rentNaira),
    rentPeriod: p.rentPeriod,
    agencyFeeKobo: K(p.agencyFeeNaira),
    agreementFeeKobo: K(p.agreementFeeNaira),
    legalFeeKobo: K(p.legalFeeNaira),
    cautionFeeKobo: K(p.cautionFeeNaira),
    serviceChargeKobo: K(p.serviceChargeNaira),
    otherCharges: p.otherCharges.map((c) => ({ label: c.label, amountKobo: K(c.amountNaira) })),
    agencyFeeParty: p.agencyFeeParty,
    noAgencyFeeConfirmed: p.noAgencyFeeConfirmed,
    thirdPartyName: p.agencyFeeParty === "third_party" ? (p.thirdPartyName ?? null) : null,
  };
  const moveOutDate = parseISODate(input.moveOutDate);
  const flags: string[] = [];
  if (asksForPayment(input.description) || asksForPayment(input.neighbourhoodNotes)) flags.push("payment_request");
  return {
    doc: {
      category: input.category,
      title: input.title,
      description: input.description,
      address: input.address,
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms,
      furnishing: input.furnishing,
      amenities: [...new Set(input.amenities)],
      neighbourhoodNotes: input.neighbourhoodNotes || null,
      pricing,
      annualRentKobo: exitAnnualRentKobo(pricing),
      totalUpfrontKobo: exitCostBreakdown(pricing).totalKobo,
      noAgencyFee: isAgencyFree(pricing),
      moveOutDate,
      availableFrom: input.availableFrom ? parseISODate(input.availableFrom) : moveOutDate,
      room: input.room ?? null,
      reasonForLeaving: input.reasonForLeaving || null,
      landlordInformed: input.landlordInformed,
      videoUrls: input.videoUrls,
      inspectionWindows: input.inspectionWindows,
      fingerprint: listingFingerprint({ ...input.address, category: input.category, bedrooms: input.bedrooms }),
    },
    flags,
  };
}

/** What a landlord agrees to. If any of this changes, an earlier approval no longer applies. */
export function termsOf(l: Pick<IExitListing, "type" | "category" | "address" | "bedrooms" | "pricing" | "availableFrom" | "room">): Record<string, unknown> {
  const p = l.pricing;
  return {
    type: l.type,
    category: l.category,
    bedrooms: l.bedrooms,
    address: { state: l.address.state, lga: l.address.lga, neighbourhood: l.address.neighbourhood, line1: l.address.line1 ?? null },
    pricing: {
      rentKobo: p.rentKobo,
      rentPeriod: p.rentPeriod,
      agencyFeeKobo: p.agencyFeeKobo,
      agreementFeeKobo: p.agreementFeeKobo,
      legalFeeKobo: p.legalFeeKobo,
      cautionFeeKobo: p.cautionFeeKobo,
      serviceChargeKobo: p.serviceChargeKobo,
      otherCharges: p.otherCharges.map((c) => ({ label: c.label, amountKobo: c.amountKobo })),
      agencyFeeParty: p.agencyFeeParty,
      thirdPartyName: p.thirdPartyName ?? null,
    },
    availableFrom: toISODate(new Date(l.availableFrom)),
    maxOccupants: l.room?.maxOccupants ?? null,
  };
}

/* ============================== Access ============================== */

/** The actor's standing on a listing. The landlord counts only once a request has reached them. */
export function partyOf(actor: Actor | null, l: Pick<ExitDoc, "ownerId" | "landlordId" | "status">): "owner" | "landlord" | "admin" | null {
  if (!actor) return null;
  if (l.ownerId.toString() === actor.userId) return "owner";
  if (actor.role === "landlord" && l.landlordId?.toString() === actor.userId && l.status !== "draft") return "landlord";
  return actor.role === "admin" ? "admin" : null;
}

function requireTenant(actor: Actor) {
  if (actor.role !== "tenant") {
    throw errors.forbidden(actor.role === "landlord" ? "Landlords list homes from their own dashboard. Those listings appear in ExitConnect automatically." : undefined);
  }
}

export async function getOwnExit(actor: Actor, id: string): Promise<ExitDoc> {
  await connectDb();
  const l = await ExitListing.findOne({ _id: assertId(id), ownerId: actor.userId }).lean();
  if (!l) throw errors.notFound("Listing not found");
  return l as ExitDoc;
}

/**
 * The only way a listing changes status. Checks the transition table for this party, then updates
 * conditionally on the old status so two people acting at once can't both succeed.
 */
export async function transition(l: ExitDoc, to: ExitStatus, by: ExitParty, set: Record<string, unknown> = {}, session?: ClientSession | null): Promise<ExitDoc> {
  if (!canTransition(l.status, to, by)) throw errors.conflict("This listing can't be changed that way right now");
  const next = await ExitListing.findOneAndUpdate({ _id: l._id, status: l.status }, { $set: { ...set, status: to } }, { returnDocument: "after", session: session ?? undefined, runValidators: true }).lean();
  if (!next) throw errors.conflict("This listing just changed. Refresh and try again.");
  return next as ExitDoc;
}

/** Tell everyone who is actively interested that something about the home changed. */
export async function notifyInterested(l: Pick<ExitDoc, "_id" | "title">, event: string, title: string, body: string, except: string[] = []) {
  const [enq, visits] = await Promise.all([
    ExitEnquiry.find({ listingId: l._id, active: true }).select("seekerId").lean(),
    ExitInspection.find({ listingId: l._id, active: true }).select("seekerId").lean(),
  ]);
  const ids = [...new Set([...enq, ...visits].map((e) => e.seekerId.toString()))].filter((i) => !except.includes(i));
  for (const userId of ids) {
    await notify({ userId, type: "exit_listing_update", title, body, link: `/exit-connect/${l._id}`, relatedResourceId: l._id.toString(), dedupeKey: `exit:${l._id}:${event}:${userId}` });
  }
}

/** Call off visits that can no longer happen (home reserved, taken, withdrawn or no longer approved). */
export async function cancelOpenInspections(listingId: mongoose.Types.ObjectId, reason: string, exceptSeeker?: string) {
  await ExitInspection.updateMany(
    { listingId, active: true, ...(exceptSeeker ? { seekerId: { $ne: new ObjectId(exceptSeeker) } } : {}) },
    { $set: { status: "cancelled", active: false, cancelledBy: "system", reason } },
  );
}

/* ============================== Create & manage ============================== */

/** Homes this tenant already has on Homebase, so they don't retype them. */
export async function exitPrefills(actor: Actor) {
  requireTenant(actor);
  await connectDb();
  const rows = await Tenancy.find({ tenantId: actor.userId, status: "active" }).select("propertyId unitId endDate rentSchedule frequency").populate<{ propertyId: { name: string; address: { line1: string; city: string; lga?: string | null; state: string } } | null }>("propertyId", "name address").lean();
  return rows
    .filter((t) => t.propertyId)
    .map((t) => ({ tenancyId: t._id.toString(), name: t.propertyId!.name, line1: t.propertyId!.address.line1, lga: t.propertyId!.address.lga ?? "", neighbourhood: t.propertyId!.address.city, state: t.propertyId!.address.state, endDate: toISODate(t.endDate) }));
}

async function duplicateFlags(ownerId: string, fingerprint: string | null, excludeId?: string): Promise<string[]> {
  if (!fingerprint) return [];
  const live = { fingerprint, _id: { $ne: excludeId ? new ObjectId(excludeId) : null } };
  if (await ExitListing.exists({ ...live, ownerId, status: { $in: [...EXIT_PUBLIC_STATUSES, "draft"] } })) throw errors.conflict("You already have a listing for this home. Edit that one instead.");
  const [exit, direct] = await Promise.all([ExitListing.exists({ ...live, status: { $in: EXIT_PUBLIC_STATUSES } }), Listing.exists({ fingerprint, status: "published" })]);
  return exit || direct ? ["possible_duplicate"] : [];
}

export async function createExitListing(actor: Actor, input: ExitListingInput) {
  requireTenant(actor);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before listing a home");
  await connectDb();
  await rateLimit({ bucket: "exit-create", limit: 10, windowSeconds: 86400 }, actor.userId);
  const open = await ExitListing.countDocuments({ ownerId: actor.userId, status: { $nin: ["occupied", "withdrawn", "expired"] } });
  if (open >= EXIT_MAX_OPEN_LISTINGS) throw errors.conflict(`You can have ${EXIT_MAX_OPEN_LISTINGS} open listings at a time`);

  let link: { tenancyId?: mongoose.Types.ObjectId; propertyId?: mongoose.Types.ObjectId; landlordId?: mongoose.Types.ObjectId; checks?: IExitListing["checks"] } = {};
  if (input.tenancyId) {
    const t = await Tenancy.findOne({ _id: input.tenancyId, tenantId: actor.userId, status: "active" }).select("propertyId landlordId").lean();
    if (!t) throw errors.notFound("Tenancy not found");
    // The street address comes from the landlord's own record, so a proven tenancy can't be used to advertise somewhere else.
    const prop = await Property.findById(t.propertyId).select("address").lean();
    if (prop) input.address = { ...input.address, line1: prop.address.line1, lga: isLagosLga(prop.address.lga) ? prop.address.lga : input.address.lga };
    link = { tenancyId: t._id, propertyId: t.propertyId, landlordId: t.landlordId, checks: { tenancy: { at: new Date(), method: "homebase_tenancy" } } };
  }
  const { doc, flags } = docFrom(input);
  const dup = await duplicateFlags(actor.userId, doc.fingerprint);
  const l = await ExitListing.create({ ...doc, ...link, type: input.type, ownerId: actor.userId, flags: [...flags, ...dup], expiresAt: exitExpiry(doc.availableFrom, new Date()) });
  await audit(actor, "exit_listing.created", "ExitListing", l._id.toString(), { type: input.type, fromTenancy: Boolean(input.tenancyId) });
  return l.toObject() as ExitDoc;
}

export async function updateExitListing(actor: Actor, id: string, input: ExitListingInput) {
  const l = await getOwnExit(actor, id);
  if (["reserved", "occupied", "withdrawn"].includes(l.status)) throw errors.conflict("This listing can no longer be edited");
  if (input.type !== l.type) throw errors.validation("The listing type can't be changed. Create a new listing instead.");
  if (l.propertyId) {
    const prop = await Property.findById(l.propertyId).select("address").lean();
    if (prop) input.address = { ...input.address, line1: prop.address.line1, lga: isLagosLga(prop.address.lga) ? prop.address.lga : input.address.lga };
  }
  const { doc, flags } = docFrom(input);
  const dup = await duplicateFlags(actor.userId, doc.fingerprint, id);
  const kept = l.flags.filter((f) => f !== "payment_request" && f !== "possible_duplicate");
  const changed = JSON.stringify(termsOf(l)) !== JSON.stringify(termsOf({ ...l, ...doc } as ExitDoc));
  const set: Record<string, unknown> = { ...doc, flags: [...new Set([...kept, ...flags, ...dup])], expiresAt: exitExpiry(doc.availableFrom, new Date()), expiryWarnedAt: null };
  const needsNewApproval = changed && l.status !== "draft";
  if (changed) set.termsVersion = l.termsVersion + 1;

  if (needsNewApproval || l.status === "landlord_rejected") {
    // The landlord agreed to (or declined) different terms: back to draft until they are asked again.
    await transition(l, "draft", "owner", { ...set, approvalLevel: "none", approvedAt: null });
    await LandlordApproval.updateMany({ listingId: l._id, status: { $in: ["pending", "approved"] } }, { $set: { status: "superseded" } });
    if (isPublicStatus(l.status)) {
      await cancelOpenInspections(l._id, "The listing's terms changed and the landlord has to approve them again.");
      await notifyInterested(l, `terms:${l.termsVersion}`, `Details changed: ${l.title}`, "The rent, dates or other terms changed. The listing is hidden until the landlord approves the new terms.");
    }
  } else {
    const r = await ExitListing.updateOne({ _id: l._id, status: l.status }, { $set: set }, { runValidators: true });
    if (!r.matchedCount) throw errors.conflict("This listing just changed. Refresh and try again.");
  }
  await audit(actor, "exit_listing.updated", "ExitListing", id, { termsChanged: changed, approvalReset: needsNewApproval });
  return { approvalReset: needsNewApproval };
}

export const exitActionInput = z.object({
  action: z.enum(["pause", "resume", "open", "renew", "withdraw", "release", "mark_occupied", "revoke_approval"]),
  note: shortText(1000).optional(),
});

/** Owner and landlord controls. Who may do what is decided by the transition table, not by the caller. */
export async function setExitState(actor: Actor, id: string, input: z.infer<typeof exitActionInput>) {
  await connectDb();
  const l = (await ExitListing.findById(assertId(id)).lean()) as ExitDoc | null;
  const party = l ? partyOf(actor, l) : null;
  if (!l || (party !== "owner" && party !== "landlord")) throw errors.notFound("Listing not found");
  const now = new Date();
  switch (input.action) {
    case "pause":
    case "resume":
      if (!isPublicStatus(l.status)) throw errors.conflict("Only live listings can be paused");
      await ExitListing.updateOne({ _id: l._id }, { $set: { pausedAt: input.action === "pause" ? now : null } });
      break;
    case "open":
      await transition(l, "active", party, { pausedAt: null });
      break;
    case "renew": {
      if (l.status !== "expired") throw errors.conflict("Only expired listings can be renewed");
      if (l.approvalLevel !== "confirmed" && l.approvalLevel !== "unconfirmed") throw errors.conflict("The landlord hasn't approved this listing. Edit it and ask for approval again.");
      await transition(l, "active", party, { expiresAt: exitExpiry(l.availableFrom, now), expiryWarnedAt: null, pausedAt: null });
      break;
    }
    case "withdraw":
      await transition(l, "withdrawn", party);
      await LandlordApproval.updateMany({ listingId: l._id, status: "pending" }, { $set: { status: "superseded" } });
      await notifyInterested(l, "withdrawn", `No longer available: ${l.title}`, "This listing was withdrawn. Any inspection you booked is cancelled.");
      await closeListing(l, "This listing was withdrawn.");
      break;
    case "release": {
      if (l.status !== "reserved") throw errors.conflict("This home isn't reserved");
      await transition(l, "active", party, { reservedForId: null, reservedAt: null });
      await ExitEnquiry.updateMany({ listingId: l._id, status: "approved" }, { $set: { status: "declined", active: false, decidedAt: now, decisionNote: input.note ?? null } });
      if (l.reservedForId) {
        await notify({ userId: l.reservedForId.toString(), type: "exit_enquiry", title: `Reservation ended: ${l.title}`, body: input.note ?? "The landlord ended the reservation for this home.", link: `/exit-connect/${l._id}`, dedupeKey: `exit-release:${l._id}:${now.getTime()}` });
      }
      await notifyInterested(l, `released:${now.getTime()}`, `Available again: ${l.title}`, "The reservation on this home ended. You can arrange an inspection again.");
      break;
    }
    case "mark_occupied":
      await transition(l, "occupied", party, { occupiedAt: now, converted: Boolean(l.reservedForId) });
      await notifyInterested(l, "occupied", `Taken: ${l.title}`, "This home has been let.", l.reservedForId ? [l.reservedForId.toString()] : []);
      if (party === "landlord") await notify({ userId: l.ownerId.toString(), type: "exit_listing_update", title: `Your home has been let: ${l.title}`, body: "The landlord marked it as taken, so the listing is closed.", link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-occupied-owner:${l._id}` });
      await closeListing(l, "This home has been let.");
      break;
    case "revoke_approval":
      if (!isApprovedStatus(l.status)) throw errors.conflict("There is no approval to take back");
      await transition(l, "landlord_rejected", party, { approvalLevel: "declined", approvedAt: null, reservedForId: null, reservedAt: null });
      await LandlordApproval.updateMany({ listingId: l._id, status: "approved" }, { $set: { status: "revoked" } });
      await notifyInterested(l, `revoked:${now.getTime()}`, `No longer available: ${l.title}`, "The landlord withdrew approval for this listing.");
      await ExitEnquiry.updateMany({ listingId: l._id, status: "approved" }, { $set: { status: "declined", active: false, decidedAt: now } });
      await cancelOpenInspections(l._id, "The landlord withdrew approval for this listing.");
      await notify({ userId: l.ownerId.toString(), type: "exit_approval", title: `Landlord approval withdrawn: ${l.title}`, body: input.note ?? "The landlord withdrew approval. The listing is no longer shown.", link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-revoked:${l._id}:${now.getTime()}` });
      break;
  }
  await audit(actor, `exit_listing.${input.action}`, "ExitListing", id, { by: party, from: l.status, note: input.note ?? null });
  return { ok: true };
}

/** End open enquiries and visits when a listing is finished. */
export async function closeListing(l: Pick<ExitDoc, "_id" | "reservedForId">, reason: string) {
  await cancelOpenInspections(l._id, reason);
  await ExitEnquiry.updateMany({ listingId: l._id, active: true, status: "approved" }, { $set: { active: false } });
  await ExitEnquiry.updateMany({ listingId: l._id, active: true }, { $set: { active: false, status: "closed" } });
}

/* ============================== Reading ============================== */

/** Full view for the people who manage a listing. Never sent to the public. */
export async function getManagedExit(actor: Actor, id: string) {
  await connectDb();
  const l = (await ExitListing.findById(assertId(id)).lean()) as ExitDoc | null;
  const party = l ? partyOf(actor, l) : null;
  if (!l || !party) throw errors.notFound("Listing not found");
  const [approvals, urls] = await Promise.all([LandlordApproval.find({ listingId: l._id }).sort({ createdAt: -1 }).limit(10).select("-terms").lean(), imageUrls(l.imageAssetIds, 640)]);
  return {
    listing: l,
    party,
    images: l.imageAssetIds.map((a) => ({ id: a.toString(), url: urls.get(a.toString()) ?? `/api/assets/${a}?w=640` })),
    breakdown: exitCostBreakdown(l.pricing),
    approvals: approvals.map((a) => ({
      id: a._id.toString(),
      status: a.status,
      landlordName: a.landlordName,
      // The tenant typed this address, so they may see it. Anyone else gets no contact details.
      landlordEmail: party === "owner" && a.basis !== "homebase_tenancy" ? a.landlordEmail : null,
      createdAt: a.createdAt,
      expiresAt: a.expiresAt,
      decidedAt: a.decidedAt ?? null,
      note: a.note ?? null,
    })),
  };
}

export async function myExitListings(actor: Actor) {
  await connectDb();
  const filter = actor.role === "landlord" ? { landlordId: new ObjectId(actor.userId), status: { $nin: ["draft", "withdrawn"] } } : { ownerId: new ObjectId(actor.userId) };
  const rows = (await ExitListing.find(filter as Record<string, unknown>).sort({ updatedAt: -1 }).limit(50).lean()) as ExitDoc[];
  const urls = await imageUrls(rows.map((r) => r.imageAssetIds[0]).filter(Boolean) as mongoose.Types.ObjectId[]);
  return rows.map((l) => ({
    id: l._id.toString(),
    title: l.title,
    type: l.type,
    status: l.status,
    approvalLevel: l.approvalLevel,
    paused: Boolean(l.pausedAt),
    neighbourhood: l.address.neighbourhood,
    lga: l.address.lga,
    annualRentKobo: l.annualRentKobo,
    availableFrom: l.availableFrom,
    expiresAt: l.expiresAt,
    imageUrl: l.imageAssetIds[0] ? (urls.get(l.imageAssetIds[0].toString()) ?? null) : null,
    photos: l.imageAssetIds.length,
    stats: l.stats,
  }));
}

export async function getPublicExit(id: string, actor: Actor | null) {
  await connectDb();
  const l = (await ExitListing.findById(assertId(id)).lean()) as ExitDoc | null;
  if (!l) throw errors.notFound("Listing not found");
  const party = partyOf(actor, l);
  const visit = actor ? await ExitInspection.findOne({ listingId: l._id, seekerId: actor.userId }).sort({ createdAt: -1 }).lean() : null;
  const enquiry = actor ? await ExitEnquiry.findOne({ listingId: l._id, seekerId: actor.userId, active: true }).select("status interested conversationId").lean() : null;
  // People already dealing with this home can still open it after it closes; nobody else can.
  const involved = Boolean(party || visit || enquiry);
  const visible = isPublicStatus(l.status) && !l.pausedAt;
  if (!visible && !involved) throw errors.notFound("Listing not found");
  if (l.moderation?.at && l.status === "withdrawn" && party !== "admin" && party !== "owner") throw errors.notFound("Listing not found");

  const showExact = Boolean(party) || visit?.status === "confirmed";
  const [owner, landlord, urls] = await Promise.all([
    User.findById(l.ownerId).select("name createdAt status identityVerifiedAt emailVerifiedAt phoneVerifiedAt").lean(),
    l.landlordId && isApprovedStatus(l.status) ? User.findById(l.landlordId).select("identityVerifiedAt").lean() : null,
    imageUrls(l.imageAssetIds, 1600),
  ]);
  if (owner?.status !== "active" && !party) throw errors.notFound("Listing not found");
  return {
    listing: {
      id: l._id.toString(),
      type: l.type,
      status: l.status,
      paused: Boolean(l.pausedAt),
      approvalLevel: l.approvalLevel,
      approvedAt: l.approvedAt ?? null,
      title: l.title,
      description: l.description,
      category: l.category,
      address: { state: l.address.state, lga: l.address.lga, neighbourhood: l.address.neighbourhood, line1: showExact ? (l.address.line1 ?? null) : null },
      addressHidden: !showExact,
      bedrooms: l.bedrooms,
      bathrooms: l.bathrooms,
      furnishing: l.furnishing,
      amenities: l.amenities,
      neighbourhoodNotes: l.neighbourhoodNotes ?? null,
      rentKobo: l.pricing.rentKobo,
      rentPeriod: l.pricing.rentPeriod,
      annualRentKobo: l.annualRentKobo,
      breakdown: exitCostBreakdown(l.pricing),
      fees: feeStatements(l.pricing),
      noAgencyFee: l.noAgencyFee,
      moveOutDate: l.moveOutDate,
      availableFrom: l.availableFrom,
      room: l.room ?? null,
      images: l.imageAssetIds.map((a) => ({ id: a.toString(), url: urls.get(a.toString()) ?? `/api/assets/${a}?w=1600` })),
      videos: l.videoUrls.map((u) => videoEmbedUrl(u)).filter((u): u is string => Boolean(u)),
      inspectionWindows: l.inspectionWindows,
      checks: { tenancy: l.checks?.tenancy?.at ?? null, ownership: l.checks?.ownership?.at ?? null, landlordIdentity: Boolean(landlord?.identityVerifiedAt) },
      publishedAt: l.firstPublishedAt ?? null,
      updatedAt: l.updatedAt,
      canEnquire: visible && acceptsEnquiries(l.status),
      canInspect: visible && isInspectable(l.status),
    },
    owner: owner
      ? {
          id: l.ownerId.toString(),
          displayName: owner.name.split(" ")[0]!,
          memberSince: owner.createdAt,
          identityVerified: Boolean(owner.identityVerifiedAt),
          emailVerified: Boolean(owner.emailVerifiedAt),
          phoneVerified: Boolean(owner.phoneVerifiedAt),
        }
      : null,
    viewer: {
      party,
      enquiry: enquiry ? { status: enquiry.status, interested: enquiry.interested, conversationId: enquiry.conversationId?.toString() ?? null } : null,
      inspection: visit ? { id: visit._id.toString(), status: visit.status, startsAt: visit.startsAt } : null,
    },
  };
}
export type PublicExit = Awaited<ReturnType<typeof getPublicExit>>;

/** One view per person per day. The limiter doubles as the "already counted" record. */
export async function recordExitView(id: string, actor: Actor | null, ip: string | null) {
  await connectDb();
  const viewer = actor ? `u:${actor.userId}` : `ip:${hmac(env().APP_SECRET, `view:${ip ?? "unknown"}`).slice(0, 32)}`;
  try {
    await rateLimit({ bucket: `exit-view:${id}`, limit: 1, windowSeconds: 86400 }, viewer);
  } catch (e) {
    if (e instanceof AppError) return;
    throw e;
  }
  await ExitListing.updateOne({ _id: id, ownerId: { $ne: actor ? new ObjectId(actor.userId) : null } }, { $inc: { "stats.views": 1 } }, { timestamps: false });
}

/* ============================== Discovery ============================== */

const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" ? undefined : v), s.optional());
export const exitSearchQuery = z.object({
  q: opt(z.string().trim().max(80)),
  category: opt(z.enum(EXIT_CATEGORIES)),
  lga: opt(z.string().trim().max(80)),
  neighbourhood: opt(z.string().trim().max(80)),
  type: opt(z.enum(LISTING_CATEGORIES)),
  /** Naira per year. */
  min: opt(z.coerce.number().int().min(0).max(10_000_000_000)),
  max: opt(z.coerce.number().int().min(0).max(10_000_000_000)),
  availability: opt(z.enum(["now", "upcoming"])),
  by: opt(isoDate),
  approved: opt(z.enum(["1"])),
  no_fee: opt(z.enum(["1"])),
  amenities: opt(z.string().max(600)),
  sort: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["newest", "earliest", "price_low", "price_high"]).default("newest")),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(18),
});
export type ExitSearchQuery = z.infer<typeof exitSearchQuery>;

export interface ExitCard {
  id: string;
  href: string;
  category: ExitCategory;
  title: string;
  homeType: string;
  neighbourhood: string;
  lga: string;
  bedrooms: number;
  bathrooms: number;
  rentKobo: number;
  rentPeriod: string;
  annualRentKobo: number;
  /** Everything due at move-in on top of the first rent payment. */
  extraChargesKobo: number;
  totalUpfrontKobo: number;
  noAgencyFee: boolean;
  availableFrom: string;
  publishedAt: string | null;
  status: string;
  approvalLevel: ApprovalLevel | null;
  /** Identity of the landlord, when one is attached. Not a property check. */
  landlordIdentityVerified: boolean;
  tenancyConfirmed: boolean;
  imageUrl: string | null;
  imageCount: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Tenant listings and landlords' own listings in one result set, without copying either. */
export async function searchExit(q: ExitSearchQuery): Promise<{ items: ExitCard[]; total: number; page: number; pages: number }> {
  await connectDb();
  const today = todayInBusinessTz();
  const amenities = q.amenities ? q.amenities.split(",").filter((a) => (LISTING_FACILITIES as readonly string[]).includes(a)) : [];
  const common: Record<string, unknown> = { "address.state": { $in: LAUNCH_STATES } };
  if (q.lga) common["address.lga"] = q.lga;
  if (q.neighbourhood) common["address.neighbourhood"] = { $regex: `^${escapeRe(q.neighbourhood)}$`, $options: "i" };
  if (q.type) common.category = q.type;
  if (q.min != null || q.max != null) common.annualRentKobo = { ...(q.min != null ? { $gte: q.min * 100 } : {}), ...(q.max != null ? { $lte: q.max * 100 } : {}) };
  const date = { ...(q.availability === "upcoming" ? { $gt: today } : {}), ...(q.availability === "now" ? { $lte: today } : q.by ? { $lte: parseISODate(q.by) } : {}) };
  if (Object.keys(date).length) common.availableFrom = date;
  if (q.no_fee) common.noAgencyFee = true;
  if (q.q) {
    const r = { $regex: escapeRe(q.q), $options: "i" };
    common.$or = [{ "address.neighbourhood": r }, { "address.lga": r }, { title: r }];
  }
  const exitMatch: Record<string, unknown> = { ...common, status: { $in: EXIT_PUBLIC_STATUSES }, pausedAt: null };
  if (q.category && q.category !== "direct_landlord") exitMatch.type = q.category;
  if (q.approved) exitMatch.approvalLevel = "confirmed";
  if (amenities.length) exitMatch.amenities = { $all: amenities };
  const directMatch: Record<string, unknown> = { ...common, status: "published", "pricing.rentPeriod": { $ne: "nightly" } };
  if (amenities.length) directMatch.facilities = { $all: amenities };

  const identity: PipelineStage.Lookup = { $lookup: { from: User.collection.name, localField: "landlordId", foreignField: "_id", pipeline: [{ $project: { _id: 0, v: "$identityVerifiedAt", status: 1 } }], as: "landlord" } };
  const shape = (o: Record<string, unknown>): PipelineStage.Project => ({
    $project: {
      title: 1, homeType: "$category", neighbourhood: "$address.neighbourhood", lga: "$address.lga", bedrooms: 1, bathrooms: 1,
      rentKobo: "$pricing.rentKobo", rentPeriod: "$pricing.rentPeriod", annualRentKobo: 1, noAgencyFee: 1, availableFrom: 1, status: 1,
      image: { $first: "$imageAssetIds" }, imageCount: { $size: { $ifNull: ["$imageAssetIds", []] } },
      landlordIdentityVerified: { $gt: [{ $first: "$landlord.v" }, null] },
      ...o,
    },
  });
  const exitStages: PipelineStage[] = [
    { $match: exitMatch },
    identity,
    shape({ cat: "$type", totalUpfrontKobo: 1, publishedAt: "$firstPublishedAt", approvalLevel: 1, tenancyConfirmed: { $gt: ["$checks.tenancy", null] } }),
  ];
  const directStages: PipelineStage[] = [
    { $match: directMatch },
    identity,
    ...(q.approved ? [{ $match: { "landlord.v": { $type: "date" } } } as PipelineStage] : []),
    shape({ cat: "direct_landlord", totalUpfrontKobo: "$moveInTotalKobo", publishedAt: 1, approvalLevel: null, tenancyConfirmed: { $literal: false } }),
  ];
  const sort: Record<ExitSearchQuery["sort"], Record<string, 1 | -1>> = {
    newest: { publishedAt: -1, _id: -1 },
    earliest: { availableFrom: 1, _id: 1 },
    price_low: { annualRentKobo: 1, _id: 1 },
    price_high: { annualRentKobo: -1, _id: 1 },
  };
  const tail: PipelineStage[] = [{ $sort: sort[q.sort] }, { $facet: { items: [{ $skip: (q.page - 1) * q.pageSize }, { $limit: q.pageSize }], count: [{ $count: "n" }] } }];
  type Row = Omit<ExitCard, "id" | "href" | "category" | "imageUrl" | "availableFrom" | "publishedAt" | "extraChargesKobo"> & { _id: mongoose.Types.ObjectId; cat: ExitCategory; image?: mongoose.Types.ObjectId; availableFrom: Date; publishedAt?: Date | null };
  type Out = { items: Row[]; count: { n: number }[] };
  const [res] =
    q.category === "direct_landlord"
      ? await Listing.aggregate<Out>([...directStages, ...tail])
      : await ExitListing.aggregate<Out>([...exitStages, ...(q.category ? [] : [{ $unionWith: { coll: Listing.collection.name, pipeline: directStages as never } } as PipelineStage]), ...tail]);
  const rows = res?.items ?? [];
  const total = res?.count[0]?.n ?? 0;
  const urls = await imageUrls(rows.map((r) => r.image).filter((x): x is mongoose.Types.ObjectId => Boolean(x)));
  return {
    items: rows.map(({ _id, cat, image, ...r }) => ({
      ...r,
      id: _id.toString(),
      href: cat === "direct_landlord" ? `/homes/${_id}` : `/exit-connect/${_id}`,
      category: cat,
      extraChargesKobo: Math.max(0, r.totalUpfrontKobo - r.rentKobo),
      availableFrom: new Date(r.availableFrom).toISOString(),
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      imageUrl: image ? (urls.get(image.toString()) ?? null) : null,
    })),
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

/** Conversations opened from a listing, for the owner's management page. */
export async function exitConversationId(listingId: string, a: string, b: string) {
  const c = await Conversation.findOne({ kind: "exit_listing", exitListingId: listingId, pairKey: [a, b].sort().join(":") }).select("_id").lean();
  return c?._id.toString() ?? null;
}
