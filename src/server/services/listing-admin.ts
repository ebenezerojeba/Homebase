import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { errors } from "@/lib/errors";
import { CONFIRM_REMINDER_DAYS, LISTING_CHECKS, deriveVerification, type ListingCheck } from "@/lib/marketplace";
import { shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { Asset, AuditLog, CHECK_METHODS, Listing, ListingImportBatch, User, VerificationRequest, type IListing } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { assertId } from "./access";
import { audit } from "./audit";
import { recomputeCacheForListing, requirePermission } from "./commute";
import { applyListingMedia, applyListingUpdate, createListingFor, imageUrls, type ListingInput, type mediaInput } from "./listings";
import { notify } from "./notifications";

type ListingDoc = IListing & { _id: mongoose.Types.ObjectId };

/* ============================== Checks ============================== */

export const checkInput = z.object({
  method: z.enum(CHECK_METHODS),
  note: shortText(1000).optional(),
  /** Contact checks: staff also confirmed the current price and availability with the landlord. */
  confirmedPriceAndAvailability: z.boolean().optional(),
});

/** Recomputes the card-level verification from the recorded checks (and any open request). */
export async function refreshListingVerification(listingId: string) {
  const l = await Listing.findById(listingId).select("checks").lean();
  if (!l) return null;
  const pending = Boolean(await VerificationRequest.exists({ listingId: l._id, status: { $in: ["pending", "more_info"] } }));
  const level = deriveVerification(l.checks, pending);
  await Listing.updateOne({ _id: l._id }, { $set: { verification: level } });
  return level;
}

/**
 * Records one check against a listing. Contact checks need the moderation or verification permission;
 * ownership and inspection checks need verification. Each is audited with who, when and how.
 */
export async function recordListingCheck(actor: Actor, id: string, check: ListingCheck, input: z.infer<typeof checkInput>, opts: { skipPermission?: boolean } = {}) {
  if (!opts.skipPermission) requirePermission(actor, check === "contact" && !(actor.permissions ?? []).includes("verification") ? "moderation" : "verification");
  await connectDb();
  const l = await Listing.findById(assertId(id)).select("_id landlordId title status checks").lean();
  if (!l) throw errors.notFound("Listing not found");
  if (check === "inspection" && !["in_person", "site_visit"].includes(input.method)) throw errors.validation("An inspection must be an in-person site visit");
  if (check === "ownership" && input.method !== "documents") throw errors.validation("Ownership checks are document reviews");
  const now = new Date();
  const set: Record<string, unknown> = { [`checks.${check}`]: { at: now, by: new mongoose.Types.ObjectId(actor.userId), method: input.method, note: input.note ?? null } };
  if (check === "contact" && input.confirmedPriceAndAvailability) {
    set.lastConfirmedAt = now;
    set.lastConfirmedBy = "homebase";
  }
  await Listing.updateOne({ _id: l._id }, { $set: set });
  const level = await refreshListingVerification(l._id.toString());
  await audit(actor, `admin.listing_check_${check}`, "Listing", l._id.toString(), { method: input.method, note: input.note ?? null, level, confirmedPriceAndAvailability: Boolean(input.confirmedPriceAndAvailability) });
  return { level };
}

export async function revokeListingCheck(actor: Actor, id: string, check: ListingCheck, reason: string) {
  requirePermission(actor, "verification");
  await connectDb();
  const l = await Listing.findById(assertId(id)).select("_id").lean();
  if (!l) throw errors.notFound("Listing not found");
  if (!reason.trim()) throw errors.validation("Say why this check is being withdrawn");
  await Listing.updateOne({ _id: l._id }, { $set: { [`checks.${check}`]: null } });
  const level = await refreshListingVerification(l._id.toString());
  await audit(actor, `admin.listing_check_${check}_revoked`, "Listing", l._id.toString(), { reason, level });
  return { level };
}

/* ============================== Dashboard ============================== */

const PRICE_BUCKETS = [
  { label: "Under ₦500k", max: 500_000 },
  { label: "₦500k–₦1m", max: 1_000_000 },
  { label: "₦1m–₦2m", max: 2_000_000 },
  { label: "₦2m–₦5m", max: 5_000_000 },
  { label: "₦5m–₦10m", max: 10_000_000 },
  { label: "Over ₦10m", max: Infinity },
];

/** Aggregate counts only, no personal data. Price ranges use annual rent of live listings. */
export async function adminListingStats(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  const remindBefore = new Date(Date.now() - CONFIRM_REMINDER_DAYS * 86400_000);
  const [byStatus, byVerification, byLga, byCategory, prices, recent, awaitingConfirmation] = await Promise.all([
    Listing.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    Listing.aggregate<{ _id: string; n: number }>([{ $match: { status: { $nin: ["removed", "draft"] } } }, { $group: { _id: "$verification", n: { $sum: 1 } } }]),
    Listing.aggregate<{ _id: string; n: number }>([{ $match: { status: "published" } }, { $group: { _id: "$address.lga", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Listing.aggregate<{ _id: string; n: number }>([{ $match: { status: "published" } }, { $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Listing.find({ status: "published", annualRentKobo: { $gt: 0 } }).select("annualRentKobo").lean(),
    Listing.find({ status: { $ne: "draft" } }).sort({ "moderation.submittedAt": -1, createdAt: -1 }).limit(10).select("title status address.neighbourhood address.lga createdAt moderation.submittedAt source.channel verification").lean(),
    Listing.find({ status: "published", $or: [{ lastConfirmedAt: { $lt: remindBefore } }, { lastConfirmedAt: null }] }).sort({ lastConfirmedAt: 1 }).limit(25).select("title address.neighbourhood lastConfirmedAt landlordId").lean(),
  ]);
  const s = Object.fromEntries(byStatus.map((r) => [r._id, r.n])) as Record<string, number>;
  const v = Object.fromEntries(byVerification.map((r) => [r._id, r.n])) as Record<string, number>;
  const buckets = PRICE_BUCKETS.map((b) => ({ label: b.label, n: 0 }));
  for (const p of prices) {
    const naira = p.annualRentKobo / 100;
    const i = PRICE_BUCKETS.findIndex((b) => naira < b.max);
    buckets[i === -1 ? buckets.length - 1 : i]!.n++;
  }
  const total = Object.values(s).reduce((a, b) => a + b, 0);
  return {
    totalSubmitted: total - (s.draft ?? 0),
    drafts: s.draft ?? 0,
    published: s.published ?? 0,
    pending: s.pending_review ?? 0,
    rejected: s.rejected ?? 0,
    unavailable: (s.paused ?? 0) + (s.let ?? 0),
    expired: s.expired ?? 0,
    suspended: s.suspended ?? 0,
    archived: s.removed ?? 0,
    verified: v.property_verified ?? 0,
    partlyChecked: (v.contact_verified ?? 0) + (v.documents_reviewed ?? 0) + (v.inspected ?? 0),
    byLga: byLga.map((r) => ({ label: r._id, n: r.n })),
    byCategory: byCategory.map((r) => ({ label: r._id, n: r.n })),
    byPrice: buckets,
    recent,
    awaitingConfirmation,
  };
}

export const adminListQuery = z.object({
  status: z.string().max(30).optional(),
  lga: z.string().max(80).optional(),
  q: z.string().trim().max(100).optional(),
  source: z.string().max(30).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export async function adminListListings(actor: Actor, q: z.infer<typeof adminListQuery>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.lga) filter["address.lga"] = q.lga;
  if (q.source) filter["source.channel"] = q.source;
  if (q.q) {
    const re = { $regex: q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ title: re }, { "address.neighbourhood": re }];
  }
  const size = 30;
  const [items, total] = await Promise.all([
    Listing.find(filter)
      .sort({ updatedAt: -1 })
      .skip((q.page - 1) * size)
      .limit(size)
      .populate<{ landlordId: { name: string; email: string } }>("landlordId", "name email")
      .select("title status verification address pricing.rentKobo pricing.rentPeriod imageAssetIds lastConfirmedAt updatedAt source.channel flags featuredUntil")
      .lean(),
    Listing.countDocuments(filter),
  ]);
  return { items, total, page: q.page, pageSize: size };
}

/** Full admin view of one listing: record, owner, private evidence, checks with staff names, audit trail. */
export async function adminGetListing(actor: Actor, id: string) {
  requirePermission(actor, "moderation");
  await connectDb();
  const l = (await Listing.findById(assertId(id)).lean()) as ListingDoc | null;
  if (!l) throw errors.notFound("Listing not found");
  const staffIds = LISTING_CHECKS.map((c) => l.checks?.[c]?.by).filter(Boolean) as mongoose.Types.ObjectId[];
  const canSeeDocs = (actor.permissions ?? []).includes("verification");
  const [landlord, staff, docs, trail, requests, batch, urls] = await Promise.all([
    User.findById(l.landlordId).select("name email phone role identityVerifiedAt emailVerifiedAt phoneVerifiedAt partner createdAt").lean(),
    User.find({ _id: { $in: [...staffIds, ...(l.source?.enteredBy ? [l.source.enteredBy] : [])] } }).select("name").lean(),
    canSeeDocs ? Asset.find({ listingId: l._id, kind: "listing_authority_document", status: "active" }).select("displayName createdAt").lean() : Promise.resolve([]),
    AuditLog.find({ resourceType: "Listing", resourceId: l._id.toString() }).sort({ at: -1 }).limit(100).lean(),
    VerificationRequest.find({ listingId: l._id }).sort({ createdAt: -1 }).limit(10).select("type status createdAt reviewedAt").lean(),
    l.source?.importBatchId ? ListingImportBatch.findById(l.source.importBatchId).select("fileName createdAt channel").lean() : Promise.resolve(null),
    imageUrls(l.imageAssetIds, 480),
  ]);
  const actorIds = trail.map((t) => t.actorId).filter((x): x is NonNullable<typeof x> => x != null);
  const actors = await User.find({ _id: { $in: actorIds } }).select("name role").lean();
  const names = new Map([...staff, ...actors].map((u) => [u._id.toString(), u.name]));
  return {
    listing: l,
    landlord,
    names,
    docs,
    requests,
    batch,
    images: l.imageAssetIds.map((a, i) => ({ id: a.toString(), url: urls.get(a.toString()) ?? `/api/assets/${a}`, caption: l.imageCaptions[i] ?? "", tag: l.imageTags?.[i] ?? "other" })),
    trail: trail.map((t) => ({ id: t._id.toString(), at: t.at, action: t.action, actor: t.actorId ? (names.get(t.actorId.toString()) ?? t.actorRole) : "System", metadata: t.metadata })),
  };
}

/* ============================== Admin entry and edits ============================== */

export const adminCreateInput = z.object({
  landlordEmail: z.string().trim().toLowerCase().email("Enter the landlord's account email"),
  sourceNote: z.string().trim().min(10, "Say how Homebase got this listing (who, when, how)").max(1000),
});

/**
 * Admin entry of a listing collected from a landlord or verified partner. The landlord must have a Homebase
 * account (no stand-in profiles); the listing is created as their draft and they're told about it.
 */
export async function adminCreateListing(actor: Actor, meta: z.infer<typeof adminCreateInput>, input: ListingInput) {
  requirePermission(actor, "moderation");
  await connectDb();
  const owner = await User.findOne({ email: meta.landlordEmail, role: "landlord", status: "active" }).select("_id name").lean();
  if (!owner) throw errors.validation("No active landlord account uses that email. Ask the landlord to sign up first, then add the listing.", { landlordEmail: ["No landlord account found"] });
  const l = await createListingFor(actor, owner._id.toString(), input, { channel: "admin_entry", enteredBy: actor.userId, note: meta.sourceNote });
  await notify({
    userId: owner._id.toString(),
    type: "listing_update",
    title: `Homebase added a draft listing for you: ${l.title}`,
    body: "Please check every detail and price. It won't be published until Homebase confirms them with you.",
    link: `/landlord/listings/${l._id}`,
    dedupeKey: `admin_entry:${l._id}`,
  });
  return l;
}

export async function adminUpdateListing(actor: Actor, id: string, input: ListingInput, note: string | null) {
  requirePermission(actor, "moderation");
  await connectDb();
  const l = (await Listing.findById(assertId(id)).lean()) as ListingDoc | null;
  if (!l || l.status === "removed") throw errors.notFound("Listing not found");
  if (!note || note.trim().length < 5) throw errors.validation("Say what you changed and why (the landlord sees this)", { note: ["Required"] });
  const r = await applyListingUpdate(actor, l, input, { reviewOnMaterialChange: false, note });
  await notify({
    userId: l.landlordId.toString(),
    type: "listing_update",
    title: `Homebase edited your listing: ${l.title}`,
    body: note,
    link: `/landlord/listings/${l._id}`,
    dedupeKey: `admin_edit:${l._id}:${Date.now()}`,
  });
  return r;
}

export async function adminSetListingMedia(actor: Actor, id: string, input: z.infer<typeof mediaInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const l = (await Listing.findById(assertId(id)).lean()) as ListingDoc | null;
  if (!l) throw errors.notFound("Listing not found");
  await applyListingMedia(l, input);
  await audit(actor, "admin.listing_media", "Listing", l._id.toString(), { photos: input.imageAssetIds.length });
  await recomputeCacheForListing(l._id.toString());
}
