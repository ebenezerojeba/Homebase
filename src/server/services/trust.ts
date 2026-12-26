import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { objectId, shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import {
  Asset,
  Block,
  Conversation,
  ExitListing,
  Listing,
  Message,
  REPORT_REASONS,
  REPORT_TARGETS,
  Report,
  RoommateProfile,
  RoomShareListing,
  User,
  VERIFICATION_TYPES,
  VerificationRequest,
  ViewingBooking,
} from "@/server/models";
import { storageProvider } from "@/server/providers/storage";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { assertId } from "./access";
import { assertOwnAssetsWhere } from "./assets";
import { audit } from "./audit";
import { recomputeCacheForListing, requirePermission } from "./commute";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
const DOCUMENT_RETENTION_DAYS = 90;
export const AUTO_FLAG_REPORTS = 3;

/* ============================== Verification ============================== */

export const verificationInput = z.object({
  type: z.enum(VERIFICATION_TYPES),
  listingId: objectId.optional(),
  exitListingId: objectId.optional(),
  documentAssetIds: z.array(objectId).min(1, "Attach at least one document").max(6),
  note: shortText(1000).optional(),
});

/**
 * Submit documents for review. Identity → the person; ownership/authority/address → a specific listing.
 * Documents are private (owner + admins with the verification permission) and purged after review.
 */
export async function submitVerification(actor: Actor, input: z.infer<typeof verificationInput>) {
  await connectDb();
  if (actor.role === "admin") throw errors.forbidden();
  if (input.type === "tenancy" || input.exitListingId) return submitExitVerification(actor, input);
  const needsListing = input.type !== "identity";
  if (needsListing && actor.role !== "landlord") throw errors.forbidden("Only landlords can verify property listings");
  if (needsListing && !input.listingId) throw errors.validation("Choose the listing these documents are for", { listingId: ["Required"] });
  if (needsListing) {
    const l = await Listing.findOne({ _id: input.listingId, landlordId: actor.userId, status: { $ne: "removed" } }).select("_id").lean();
    if (!l) throw errors.notFound("Listing not found");
  }
  const docs = await assertOwnAssetsWhere(actor, input.documentAssetIds, {}, ["verification_document", "listing_authority_document"]);
  const open = await VerificationRequest.exists({ userId: actor.userId, type: input.type, listingId: input.listingId ?? null, status: { $in: ["pending", "more_info"] } });
  if (open) throw errors.conflict("You already have a request awaiting review for this");
  const r = await VerificationRequest.create({ userId: actor.userId, type: input.type, listingId: input.listingId ?? null, documentAssetIds: docs, note: input.note ?? null });
  await Asset.updateMany({ _id: { $in: docs } }, { $set: { verificationRequestId: r._id } });
  if (needsListing) await Listing.updateOne({ _id: input.listingId, verification: "unverified" }, { $set: { verification: "pending" } });
  await audit(actor, "verification.submitted", "VerificationRequest", r._id.toString(), { type: input.type });
  return r.toObject();
}

/**
 * ExitConnect documents. The outgoing tenant proves they live there (agreement, utility bill); the landlord
 * proves ownership or authority. Neither changes landlord approval, which only the landlord can give.
 */
async function submitExitVerification(actor: Actor, input: z.infer<typeof verificationInput>) {
  if (!input.exitListingId) throw errors.validation("Choose the listing these documents are for", { exitListingId: ["Required"] });
  const proofOfTenancy = input.type === "tenancy";
  if (!proofOfTenancy && input.type !== "ownership" && input.type !== "authority") throw errors.validation("This document type doesn't apply here");
  const l = await ExitListing.findOne({ _id: input.exitListingId, ...(proofOfTenancy ? { ownerId: actor.userId } : { landlordId: actor.userId, approvedAt: { $ne: null } }) }).select("_id").lean();
  if (!l) throw errors.notFound("Listing not found");
  const docs = await assertOwnAssetsWhere(actor, input.documentAssetIds, {}, ["verification_document"]);
  if (await VerificationRequest.exists({ userId: actor.userId, type: input.type, exitListingId: l._id, status: { $in: ["pending", "more_info"] } })) throw errors.conflict("You already have a request awaiting review for this");
  const r = await VerificationRequest.create({ userId: actor.userId, type: input.type, exitListingId: l._id, documentAssetIds: docs, note: input.note ?? null });
  await Asset.updateMany({ _id: { $in: docs } }, { $set: { verificationRequestId: r._id } });
  await audit(actor, "verification.submitted", "VerificationRequest", r._id.toString(), { type: input.type, exitListingId: l._id.toString() });
  return r.toObject();
}

export async function myVerification(actor: Actor) {
  await connectDb();
  const [user, requests] = await Promise.all([
    User.findById(actor.userId).select("emailVerifiedAt phoneVerifiedAt identityVerifiedAt").lean(),
    VerificationRequest.find({ userId: actor.userId }).sort({ createdAt: -1 }).limit(30).populate<{ listingId: { title: string } | null }>("listingId", "title").lean(),
  ]);
  return {
    email: Boolean(user?.emailVerifiedAt),
    phone: Boolean(user?.phoneVerifiedAt),
    identity: Boolean(user?.identityVerifiedAt),
    identityPending: requests.some((r) => r.type === "identity" && r.status === "pending"),
    requests,
  };
}

export const decisionInput = z.object({
  decision: z.enum(["approved", "rejected", "more_info"]),
  note: shortText(1000).optional(),
  /** Legacy field, ignored: approving a listing document records the ownership check (see listing checks). */
  level: z.string().max(40).optional(),
});

/** Admin decision. Identity approval never upgrades a listing; listing levels are set explicitly. */
export async function decideVerification(actor: Actor, id: string, input: z.infer<typeof decisionInput>) {
  requirePermission(actor, "verification");
  await connectDb();
  const r = await VerificationRequest.findOne({ _id: assertId(id), status: { $in: ["pending", "more_info"] } }).lean();
  if (!r) throw errors.notFound("Request not found or already decided");
  if (input.decision !== "approved" && !input.note) throw errors.validation("Explain what's missing or why", { note: ["Required"] });
  const now = new Date();
  await VerificationRequest.updateOne(
    { _id: r._id },
    {
      $set: {
        status: input.decision,
        decisionNote: input.note ?? null,
        reviewedBy: actor.userId,
        reviewedAt: now,
        purgeDocumentsAfter: input.decision === "more_info" ? null : new Date(now.getTime() + DOCUMENT_RETENTION_DAYS * 86400_000),
      },
    },
  );
  let listingLevel: string | null = null;
  if (input.decision === "approved") {
    if (r.type === "identity") {
      await User.updateOne({ _id: r.userId }, { $set: { identityVerifiedAt: now } });
      // Approvals this landlord already gave can now be shown as coming from a verified person.
      await ExitListing.updateMany({ landlordId: r.userId, approvalLevel: "unconfirmed" }, { $set: { approvalLevel: "confirmed" } });
    } else if (r.exitListingId) {
      await ExitListing.updateOne({ _id: r.exitListingId }, { $set: r.type === "tenancy" ? { "checks.tenancy": { at: now, method: "documents" } } : { "checks.ownership": { at: now, method: "documents" } } });
    } else if (r.listingId) {
      // Ownership/authority documents → ownership check. An address request needs a site visit, which is
      // recorded separately as an inspection check; approving the paperwork alone never claims a visit.
      const { recordListingCheck } = await import("./listing-admin");
      if (r.type === "ownership" || r.type === "authority") {
        await recordListingCheck(actor, r.listingId.toString(), "ownership", { method: "documents", note: input.note ?? `Verification request ${r._id}` }, { skipPermission: true });
      }
      listingLevel = (await Listing.findById(r.listingId).select("verification").lean())?.verification ?? null;
    }
  } else if (r.listingId) {
    const { refreshListingVerification } = await import("./listing-admin");
    await refreshListingVerification(r.listingId.toString());
  }
  await audit(actor, `admin.verification_${input.decision}`, "VerificationRequest", r._id.toString(), { type: r.type, listingLevel });
  const label = { identity: "Identity", ownership: "Ownership documents", authority: "Proof of authority", address: "Address", tenancy: "Proof of tenancy" }[r.type];
  await notify({
    userId: r.userId.toString(),
    type: "verification_update",
    title: input.decision === "approved" ? `${label} verified` : input.decision === "rejected" ? `${label} not verified` : `More information needed: ${label}`,
    body: input.note ?? (input.decision === "approved" ? "Your verification was approved." : "Please check your verification page."),
    link: r.type === "tenancy" ? `/tenant/exit-connect/${r.exitListingId}` : r.exitListingId ? `/landlord/exit-connect/${r.exitListingId}` : "/landlord/verification",
    dedupeKey: `verification:${r._id}:${input.decision}:${now.getTime()}`,
  });
  return { status: input.decision, listingLevel };
}

export async function verificationQueue(actor: Actor) {
  requirePermission(actor, "verification");
  await connectDb();
  return VerificationRequest.find({ status: { $in: ["pending", "more_info"] } })
    .sort({ createdAt: 1 })
    .limit(100)
    .populate<{ userId: { _id: mongoose.Types.ObjectId; name: string; email: string; role: string; identityVerifiedAt?: Date | null } }>("userId", "name email role identityVerifiedAt")
    .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; address: { neighbourhood: string; city: string; line1?: string | null } } | null }>("listingId", "title address")
    .populate<{ exitListingId: { _id: mongoose.Types.ObjectId; title: string; address: { neighbourhood: string; lga: string; line1?: string | null } } | null }>("exitListingId", "title address")
    .populate<{ documentAssetIds: { _id: mongoose.Types.ObjectId; displayName: string; mimeType: string }[] }>("documentAssetIds", "displayName mimeType")
    .lean();
}

/** Retention: delete verification documents after the decision window; keep the decision record. */
export async function purgeVerificationDocuments(now = new Date()) {
  await connectDb();
  const due = await VerificationRequest.find({ purgeDocumentsAfter: { $lte: now }, documentsPurgedAt: null }).limit(200).lean();
  const storage = storageProvider();
  for (const r of due) {
    const assets = await Asset.find({ _id: { $in: r.documentAssetIds }, status: "active" }).lean();
    for (const a of assets) {
      await storage.remove(a.storageKey, a.access, a.mimeType).catch(() => {});
      await Asset.updateOne({ _id: a._id }, { $set: { status: "deleted", deletedAt: now } });
    }
    await VerificationRequest.updateOne({ _id: r._id }, { $set: { documentsPurgedAt: now } });
  }
  return due.length;
}

/* ============================== Reports & blocks ============================== */

export const reportInput = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: objectId,
  reason: z.enum(REPORT_REASONS),
  details: shortText(2000).optional(),
});

/** Works out who owns the reported thing (and checks the reporter could actually see it). */
async function resolveReportSubject(actor: Actor, type: (typeof REPORT_TARGETS)[number], id: string): Promise<mongoose.Types.ObjectId | null> {
  switch (type) {
    case "listing":
      return (await Listing.findOne({ _id: id, status: { $in: ["published", "paused", "let", "pending_review"] } }).select("landlordId").lean())?.landlordId ?? null;
    case "room_share":
      return (await RoomShareListing.findById(id).select("ownerId").lean())?.ownerId ?? null;
    case "exit_listing":
      return (await ExitListing.findOne({ _id: id, status: { $ne: "draft" } }).select("ownerId").lean())?.ownerId ?? null;
    case "roommate_profile":
      return (await RoommateProfile.findById(id).select("userId").lean())?.userId ?? null;
    case "user":
      return (await User.exists({ _id: id })) ? new ObjectId(id) : null;
    case "message": {
      const m = await Message.findById(id).select("conversationId senderId").lean();
      if (!m) return null;
      const inConv = await Conversation.exists({ _id: m.conversationId, participantIds: new ObjectId(actor.userId) });
      return inConv ? m.senderId : null;
    }
    case "viewing": {
      const v = await ViewingBooking.findOne({ _id: id, $or: [{ seekerId: actor.userId }, { landlordId: actor.userId }] }).select("seekerId landlordId").lean();
      if (!v) return null;
      return v.seekerId.toString() === actor.userId ? v.landlordId : v.seekerId;
    }
  }
}

export async function submitReport(actor: Actor, input: z.infer<typeof reportInput>) {
  await connectDb();
  await rateLimit({ bucket: "reports", limit: 20, windowSeconds: 86400 }, actor.userId);
  const subject = await resolveReportSubject(actor, input.targetType, input.targetId);
  if (!subject) throw errors.notFound("We couldn't find what you're reporting");
  if (subject.toString() === actor.userId) throw errors.validation("You can't report your own content");
  try {
    const r = await Report.create({ reporterId: actor.userId, targetType: input.targetType, targetId: input.targetId, subjectUserId: subject, reason: input.reason, details: input.details ?? null });
    // Several independent reports → flag for priority review (not an automatic penalty).
    if (input.targetType === "listing" || input.targetType === "room_share" || input.targetType === "exit_listing") {
      const reporters = await Report.distinct("reporterId", { targetType: input.targetType, targetId: input.targetId, status: { $in: ["open", "investigating"] } });
      if (reporters.length >= AUTO_FLAG_REPORTS) {
        const M = input.targetType === "listing" ? Listing : input.targetType === "room_share" ? RoomShareListing : ExitListing;
        await (M as typeof Listing).updateOne({ _id: input.targetId }, { $addToSet: { flags: "many_reports" } });
      }
    }
    await audit(actor, "report.submitted", "Report", r._id.toString(), { targetType: input.targetType, reason: input.reason });
    return { reportId: r._id.toString() };
  } catch (e) {
    if (isDuplicateKeyError(e)) return { reportId: null, alreadyReported: true };
    throw e;
  }
}

export async function blockUser(actor: Actor, userId: string, block: boolean) {
  await connectDb();
  if (userId === actor.userId) throw errors.validation("You can't block yourself");
  if (!(await User.exists({ _id: assertId(userId) }))) throw errors.notFound();
  if (block) {
    await Block.updateOne({ blockerId: actor.userId, blockedId: userId }, { $setOnInsert: { blockerId: actor.userId, blockedId: userId } }, { upsert: true });
  } else {
    await Block.deleteOne({ blockerId: actor.userId, blockedId: userId });
  }
  await audit(actor, block ? "user.blocked" : "user.unblocked", "User", userId);
  return { blocked: block };
}

export async function listBlocked(actor: Actor) {
  await connectDb();
  return Block.find({ blockerId: actor.userId }).populate<{ blockedId: { _id: mongoose.Types.ObjectId; name: string } }>("blockedId", "name").lean();
}

/* ============================== Moderation (admin) ============================== */

export async function reportQueue(actor: Actor, status: "open" | "investigating" | "all" = "open") {
  requirePermission(actor, "moderation");
  await connectDb();
  const filter = status === "all" ? {} : { status };
  return Report.find(filter)
    .sort({ createdAt: 1 })
    .limit(200)
    .populate<{ reporterId: { name: string; email: string } }>("reporterId", "name email")
    .populate<{ subjectUserId: { _id: mongoose.Types.ObjectId; name: string; email: string } | null }>("subjectUserId", "name email")
    .lean();
}

export const resolveReportInput = z.object({ status: z.enum(["investigating", "actioned", "dismissed"]), note: shortText(1000).optional() });
export async function resolveReport(actor: Actor, id: string, input: z.infer<typeof resolveReportInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const r = await Report.findOneAndUpdate(
    { _id: assertId(id), status: { $in: ["open", "investigating"] } },
    { $set: { status: input.status, resolutionNote: input.note ?? null, ...(input.status !== "investigating" ? { resolvedBy: actor.userId, resolvedAt: new Date() } : {}) } },
    { returnDocument: "after" },
  ).lean();
  if (!r) throw errors.notFound();
  await audit(actor, `admin.report_${input.status}`, "Report", r._id.toString(), { targetType: r.targetType });
}

export const moderateListingInput = z.object({
  action: z.enum(["approve", "reject", "remove", "clear_flags", "publish", "suspend", "unsuspend", "archive", "feature", "unfeature"]),
  note: shortText(1000).optional(),
  featureDays: z.number().int().min(1).max(60).optional(),
});

export async function moderateListing(actor: Actor, id: string, input: z.infer<typeof moderateListingInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const l = await Listing.findById(assertId(id)).lean();
  if (!l) throw errors.notFound();
  if (["reject", "remove", "suspend", "archive"].includes(input.action) && !input.note) throw errors.validation("Give the landlord a reason", { note: ["Required"] });
  const now = new Date();
  const set: Record<string, unknown> = { "moderation.reviewedAt": now, "moderation.reviewedBy": actor.userId, "moderation.note": input.note ?? null };
  if (input.action === "approve") {
    if (l.status !== "pending_review") throw errors.conflict("Only listings awaiting review can be approved");
    set.status = "published";
    set.publishedAt = l.publishedAt ?? now;
    if (!l.lastConfirmedAt) set.lastConfirmedAt = l.moderation?.submittedAt ?? now;
  } else if (input.action === "publish") {
    // For listings Homebase entered or imported for a landlord: only after staff confirmed contact with them.
    if (!["draft", "pending_review", "rejected"].includes(l.status)) throw errors.conflict("Only drafts or listings awaiting review can be published");
    if (!l.checks?.contact?.at) throw errors.conflict("Record a landlord contact check (and confirm price and availability) before publishing");
    if (!l.lastConfirmedAt) throw errors.conflict("Confirm the price and availability with the landlord first");
    set.status = "published";
    set.publishedAt = l.publishedAt ?? now;
  } else if (input.action === "reject") set.status = "rejected";
  else if (input.action === "remove" || input.action === "archive") set.status = "removed";
  else if (input.action === "suspend") {
    if (["removed", "suspended"].includes(l.status)) throw errors.conflict("This listing is already off Homebase");
    set.status = "suspended";
  } else if (input.action === "unsuspend") {
    if (l.status !== "suspended") throw errors.conflict("This listing isn't suspended");
    set.status = l.publishedAt ? "published" : "draft";
    set.lastConfirmedAt = l.lastConfirmedAt ?? null;
  } else if (input.action === "feature") {
    if (l.status !== "published") throw errors.conflict("Only live listings can be featured");
    set.featuredUntil = new Date(now.getTime() + (input.featureDays ?? 14) * 86400_000);
  } else if (input.action === "unfeature") set.featuredUntil = null;
  else set.flags = [];
  if (set.status && set.status !== "published") set.featuredUntil = null;
  await Listing.updateOne({ _id: l._id }, { $set: set });
  await recomputeCacheForListing(l._id.toString());
  await audit(actor, `admin.listing_${input.action}`, "Listing", l._id.toString(), { before: { status: l.status }, after: { status: set.status ?? l.status }, note: input.note ?? null });
  if (!["clear_flags", "feature", "unfeature"].includes(input.action)) {
    const titles: Record<string, string> = {
      approve: `Your listing is live: ${l.title}`,
      publish: `Your listing is live: ${l.title}`,
      reject: `Listing needs changes: ${l.title}`,
      remove: `Listing removed: ${l.title}`,
      archive: `Listing archived: ${l.title}`,
      suspend: `Listing suspended: ${l.title}`,
      unsuspend: `Listing restored: ${l.title}`,
    };
    await notify({
      userId: l.landlordId.toString(),
      type: "listing_update",
      title: titles[input.action] ?? l.title,
      body: input.note ?? (["approve", "publish", "unsuspend"].includes(input.action) ? "It's now visible in Homebase search." : "See the listing for details."),
      link: `/landlord/listings/${l._id}`,
      dedupeKey: `moderation:${l._id}:${input.action}:${now.getTime()}`,
    });
  }
}

export async function moderationQueue(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  const [pending, flagged] = await Promise.all([
    Listing.find({ status: "pending_review" }).sort({ "moderation.submittedAt": 1 }).limit(100).populate<{ landlordId: { name: string; email: string; identityVerifiedAt?: Date | null; createdAt: Date } }>("landlordId", "name email identityVerifiedAt createdAt").lean(),
    Listing.find({ "flags.0": { $exists: true }, status: { $in: ["published", "pending_review", "paused"] } }).sort({ updatedAt: -1 }).limit(100).populate<{ landlordId: { name: string; email: string } }>("landlordId", "name email").lean(),
  ]);
  return { pending, flagged };
}

/** Heuristic signals for investigation — never automatic punishment. */
export async function suspiciousAccounts(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  const day = new Date(Date.now() - 86400_000);
  const [reported, bursty, dupes, chatty] = await Promise.all([
    Report.aggregate<{ _id: mongoose.Types.ObjectId; reports: number; reporters: mongoose.Types.ObjectId[] }>([
      { $match: { status: { $in: ["open", "investigating"] }, subjectUserId: { $ne: null } } },
      { $group: { _id: "$subjectUserId", reports: { $sum: 1 }, reporters: { $addToSet: "$reporterId" } } },
      { $match: { reports: { $gte: 2 } } },
      { $sort: { reports: -1 } },
      { $limit: 50 },
    ]),
    Listing.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { createdAt: { $gte: day } } }, { $group: { _id: "$landlordId", n: { $sum: 1 } } }, { $match: { n: { $gte: 5 } } }]),
    Listing.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { flags: "duplicate_image" } }, { $group: { _id: "$landlordId", n: { $sum: 1 } } }]),
    Conversation.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { kind: "listing", createdAt: { $gte: day } } }, { $group: { _id: "$initiatorId", n: { $sum: 1 } } }, { $match: { n: { $gte: 15 } } }]),
  ]);
  const signals = new Map<string, string[]>();
  const add = (id: mongoose.Types.ObjectId, s: string) => signals.set(id.toString(), [...(signals.get(id.toString()) ?? []), s]);
  for (const r of reported) add(r._id, `${r.reports} open reports from ${r.reporters.length} people`);
  for (const b of bursty) add(b._id, `${b.n} listings created in 24 h`);
  for (const d of dupes) add(d._id, `${d.n} listing(s) reuse photos from another account`);
  for (const c of chatty) add(c._id, `Contacted ${c.n} landlords in 24 h`);
  const users = await User.find({ _id: { $in: [...signals.keys()] } }).select("name email role status createdAt identityVerifiedAt").lean();
  return users.map((u) => ({ user: u, signals: signals.get(u._id.toString()) ?? [] })).sort((a, b) => b.signals.length - a.signals.length);
}
