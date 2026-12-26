import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { addDays, formatDateTime, todayInBusinessTz } from "@/lib/dates";
import { errors } from "@/lib/errors";
import { EXIT_LISTING_TYPES, EXIT_PUBLIC_STATUSES, EXIT_STATUSES } from "@/lib/exit-connect";
import { LAUNCH_STATES } from "@/lib/launch";
import { shortText } from "@/lib/validation";
import type { Actor } from "@/server/auth/actor";
import { connectDb } from "@/server/db";
import { ExitEnquiry, ExitInspection, ExitListing, LandlordApproval, Report, VerificationRequest, type IExitListing } from "@/server/models";
import { assertId } from "./access";
import { audit } from "./audit";
import { requirePermission } from "./commute";
import { closeListing, notifyInterested, transition, type ExitDoc } from "./exit-listings";
import { notify } from "./notifications";

/* ============================== Admin lists & moderation ============================== */

export const adminExitQuery = z.object({
  status: z.enum(EXIT_STATUSES).optional(),
  type: z.enum(EXIT_LISTING_TYPES).optional(),
  flagged: z.enum(["1"]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export async function adminListExit(actor: Actor, q: z.infer<typeof adminExitQuery>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.flagged) filter["flags.0"] = { $exists: true };
  if (q.q) {
    const r = { $regex: q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ title: r }, { "address.neighbourhood": r }, { "address.lga": r }];
  }
  const size = 25;
  type Person = { _id: mongoose.Types.ObjectId; name: string; email: string; status: string; identityVerifiedAt?: Date | null } | null;
  const [items, total] = await Promise.all([
    ExitListing.find(filter)
      .sort({ updatedAt: -1 })
      .skip((q.page - 1) * size)
      .limit(size)
      .populate<{ ownerId: Person }>("ownerId", "name email status identityVerifiedAt")
      .populate<{ landlordId: Person }>("landlordId", "name email status identityVerifiedAt")
      .lean(),
    ExitListing.countDocuments(filter),
  ]);
  return { items, total, page: q.page, pages: Math.max(1, Math.ceil(total / size)) };
}

export async function adminPendingApprovals(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  return LandlordApproval.find({ status: "pending" })
    .sort({ createdAt: 1 })
    .limit(100)
    .select("listingId tenantId landlordName landlordEmail basis createdAt expiresAt")
    .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; flags: string[] } | null }>("listingId", "title flags")
    .populate<{ tenantId: { name: string; email: string } | null }>("tenantId", "name email")
    .lean();
}

export async function adminExitActivity(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  const [enquiries, inspections, reports, verifications] = await Promise.all([
    ExitEnquiry.find().sort({ createdAt: -1 }).limit(20).select("listingId seekerId interested status createdAt").populate<{ listingId: { title: string } | null }>("listingId", "title").populate<{ seekerId: { name: string } | null }>("seekerId", "name").lean(),
    ExitInspection.find().sort({ createdAt: -1 }).limit(20).select("listingId seekerId startsAt status createdAt").populate<{ listingId: { title: string } | null }>("listingId", "title").populate<{ seekerId: { name: string } | null }>("seekerId", "name").lean(),
    Report.countDocuments({ targetType: "exit_listing", status: { $in: ["open", "investigating"] } }),
    VerificationRequest.countDocuments({ exitListingId: { $ne: null }, status: { $in: ["pending", "more_info"] } }),
  ]);
  return { enquiries, inspections, openReports: reports, openVerifications: verifications };
}

export const moderateExitInput = z.object({ action: z.enum(["remove", "clear_flags"]), note: shortText(1000).optional() });

export async function moderateExit(actor: Actor, id: string, input: z.infer<typeof moderateExitInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const l = (await ExitListing.findById(assertId(id)).lean()) as ExitDoc | null;
  if (!l) throw errors.notFound("Listing not found");
  if (input.action === "clear_flags") {
    await ExitListing.updateOne({ _id: l._id }, { $set: { flags: [] } });
  } else {
    if (!input.note) throw errors.validation("Give the owner a reason", { note: ["Required"] });
    const now = new Date();
    await transition(l, "withdrawn", "admin", { moderation: { note: input.note, at: now, by: new mongoose.Types.ObjectId(actor.userId) } });
    await LandlordApproval.updateMany({ listingId: l._id, status: "pending" }, { $set: { status: "superseded" } });
    await notifyInterested(l, "removed", `Listing removed: ${l.title}`, "Homebase removed this listing. If anyone asked you for money, don't pay, and report them to us.");
    await closeListing(l, "Homebase removed this listing.");
    await notify({ userId: l.ownerId.toString(), type: "exit_listing_update", title: `Listing removed: ${l.title}`, body: input.note, link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-removed:${l._id}` });
  }
  await audit(actor, `admin.exit_listing_${input.action}`, "ExitListing", id, { before: { status: l.status, flags: l.flags }, note: input.note ?? null });
  return { ok: true };
}

/** When an account is suspended, its ExitConnect listings stop being shown straight away. */
export async function hideExitListingsOf(userId: string) {
  await ExitListing.updateMany({ ownerId: userId, status: { $in: EXIT_PUBLIC_STATUSES }, pausedAt: null }, { $set: { pausedAt: new Date() }, $addToSet: { flags: "owner_suspended" } });
  await ExitListing.updateMany({ landlordId: userId, status: { $in: EXIT_PUBLIC_STATUSES } }, { $set: { pausedAt: new Date() }, $addToSet: { flags: "landlord_suspended" } });
}

/* ============================== Analytics ============================== */

export async function exitAnalytics(actor: Actor) {
  requirePermission(actor, "analytics");
  await connectDb();
  const live = { status: { $in: EXIT_PUBLIC_STATUSES }, pausedAt: null, "address.state": { $in: LAUNCH_STATES } };
  type Row = { _id: string; n: number; avg: number };
  const [byStatus, upcoming, approvedEver, enquiries, interested, inspections, completed, conversions, speed, byArea, byLga, feeFree, liveTotal] = await Promise.all([
    ExitListing.aggregate<{ _id: IExitListing["status"]; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    ExitListing.countDocuments({ ...live, type: "upcoming_vacancy" }),
    ExitListing.countDocuments({ approvedAt: { $ne: null } }),
    ExitEnquiry.countDocuments({}),
    ExitEnquiry.countDocuments({ interested: true }),
    ExitInspection.countDocuments({}),
    ExitInspection.countDocuments({ status: "completed" }),
    ExitListing.countDocuments({ status: "occupied", converted: true, approvedAt: { $ne: null } }),
    ExitListing.aggregate<{ avg: number }>([
      { $match: { status: "occupied", converted: true, firstPublishedAt: { $ne: null }, occupiedAt: { $ne: null } } },
      { $group: { _id: null, avg: { $avg: { $dateDiff: { startDate: "$firstPublishedAt", endDate: "$occupiedAt", unit: "day" } } } } },
    ]),
    ExitListing.aggregate<Row>([{ $match: live }, { $group: { _id: "$address.neighbourhood", n: { $sum: 1 }, avg: { $avg: "$annualRentKobo" } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 12 }]),
    ExitListing.aggregate<Row>([{ $match: { ...live, type: "upcoming_vacancy" } }, { $group: { _id: "$address.lga", n: { $sum: 1 }, avg: { $avg: "$annualRentKobo" } } }, { $sort: { avg: -1 } }, { $limit: 12 }]),
    ExitListing.countDocuments({ ...live, noAgencyFee: true }),
    ExitListing.countDocuments(live),
  ]);
  const round = (r: Row) => ({ label: r._id, n: r.n, avgKobo: Math.round(r.avg / 100) * 100 });
  return {
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])) as Partial<Record<IExitListing["status"], number>>,
    live: liveTotal,
    upcoming,
    approvedEver,
    enquiries,
    interested,
    inspections,
    completedInspections: completed,
    /** Main measure: homes that went to someone who found them here and whom the landlord chose. */
    conversions,
    averageDaysToReplace: speed[0]?.avg != null ? Math.round(speed[0].avg) : null,
    byNeighbourhood: byArea.map(round),
    averageRentByLga: byLga.map(round),
    noAgencyFeePercent: liveTotal ? Math.round((feeFree / liveTotal) * 100) : null,
  };
}

/* ============================== Scheduled upkeep ============================== */

/** Daily: lapse unanswered approvals, warn about and expire old listings, remind people of visits. Safe to re-run. */
export async function scanExitConnect(now = new Date()) {
  await connectDb();
  const out = { approvalsExpired: 0, warned: 0, expired: 0, reminded: 0, lapsedVisits: 0 };

  const lapsed = await LandlordApproval.find({ status: "pending", expiresAt: { $lte: now } }).limit(500).lean();
  for (const a of lapsed) {
    const claimed = await LandlordApproval.updateOne({ _id: a._id, status: "pending" }, { $set: { status: "expired" } });
    if (!claimed.modifiedCount) continue;
    out.approvalsExpired++;
    const l = (await ExitListing.findOne({ _id: a.listingId, status: "pending_landlord_approval" }).lean()) as ExitDoc | null;
    if (!l) continue;
    await transition(l, "draft", "system", { approvalLevel: "none" });
    await notify({ userId: l.ownerId.toString(), type: "exit_approval", title: `No answer from your landlord: ${l.title}`, body: "The approval request expired, so the listing is hidden. Speak to your landlord, then send a new request.", link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-approval-expired:${a._id}` });
    await notifyInterested(l, `lapsed:${a._id}`, `Paused: ${l.title}`, "The landlord hasn't answered yet, so this listing is hidden for now.");
  }

  const open: IExitListing["status"][] = ["pending_landlord_approval", "landlord_approved", "active"];
  const soon = await ExitListing.find({ status: { $in: open }, expiresAt: { $gt: now, $lte: addDays(now, 5) }, expiryWarnedAt: null }).limit(500).lean();
  for (const l of soon) {
    await notify({ userId: l.ownerId.toString(), type: "exit_listing_update", title: `Expiring soon: ${l.title}`, body: "Your listing comes down in a few days. If the home is still free, edit it to update the date, or renew it after it expires.", link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-expiring:${l._id}:${l.expiresAt.getTime()}` });
    await ExitListing.updateOne({ _id: l._id }, { $set: { expiryWarnedAt: now } }, { timestamps: false });
    out.warned++;
  }

  const old = (await ExitListing.find({ status: { $in: open }, expiresAt: { $lte: now } }).limit(500).lean()) as ExitDoc[];
  for (const l of old) {
    await transition(l, "expired", "system").then(
      async () => {
        out.expired++;
        await LandlordApproval.updateMany({ listingId: l._id, status: "pending" }, { $set: { status: "expired" } });
        await notify({ userId: l.ownerId.toString(), type: "exit_listing_update", title: `Listing expired: ${l.title}`, body: "It's no longer shown. Renew it if the home is still free.", link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-expired:${l._id}:${l.expiresAt.getTime()}` });
        await notifyInterested(l, `expired:${l.expiresAt.getTime()}`, `No longer listed: ${l.title}`, "This listing expired. We'll let you know if it's renewed.");
      },
      () => undefined, // changed by someone else since it was read
    );
  }

  const visits = await ExitInspection.find({ status: "confirmed", remindedAt: null, startsAt: { $gt: now, $lte: addDays(now, 1) } }).limit(500).populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string } | null }>("listingId", "title").lean();
  for (const v of visits) {
    if (!v.listingId) continue;
    for (const [who, link] of [[v.seekerId, "/tenant/exit-connect/inspections"], [v.hostId, `/tenant/exit-connect/${v.listingId._id}`]] as const) {
      await notify({ userId: who.toString(), type: "exit_inspection", title: `Inspection reminder: ${v.listingId.title}`, body: `${formatDateTime(v.startsAt)}. Don't pay anything before or during the visit.`, link, dedupeKey: `exit-insp-reminder:${v._id}:${who}:${v.startsAt.getTime()}` });
    }
    await ExitInspection.updateOne({ _id: v._id }, { $set: { remindedAt: now } });
    out.reminded++;
  }

  // A request nobody answered before the visit time shouldn't block the person from asking again.
  const stale = await ExitInspection.updateMany({ status: { $in: ["requested", "reschedule_proposed"] }, startsAt: { $lte: now } }, { $set: { status: "cancelled", active: false, cancelledBy: "system", reason: "Not confirmed in time" } });
  out.lapsedVisits = stale.modifiedCount;
  // Confirmed visits nobody recorded stop counting as open after a week.
  await ExitInspection.updateMany({ status: "confirmed", active: true, startsAt: { $lte: addDays(todayInBusinessTz(now), -7) } }, { $set: { active: false } });
  return out;
}
