import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { formatDateTime } from "@/lib/dates";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { INSPECTION_ACTIVE, INSPECTION_TRANSITIONS, isInspectable, withinAvailability, type ExitInspectionStatus, type InspectionParty } from "@/lib/exit-connect";
import { objectId, shortText } from "@/lib/validation";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { connectDb } from "@/server/db";
import { ExitInspection, ExitListing } from "@/server/models";
import { assertId } from "./access";
import { audit } from "./audit";
import type { ExitDoc } from "./exit-listings";
import { isBlockedBetween } from "./messaging";
import { notify } from "./notifications";

const HOUR = 3600_000;
const when = z.iso.datetime({ offset: true, error: "Choose a date and time" }).transform((s) => new Date(s));
export const exitInspectionInput = z.object({ startsAt: when, note: shortText(500).optional() });

function assertBookable(at: Date, l: Pick<ExitDoc, "inspectionWindows">, now = Date.now()) {
  if (at.getTime() < now + 2 * HOUR) throw errors.validation("Choose a time at least 2 hours from now", { startsAt: ["Choose a later time"] });
  if (at.getTime() > now + 60 * 24 * HOUR) throw errors.validation("Choose a time within the next 60 days", { startsAt: ["Choose an earlier date"] });
  if (!withinAvailability(at, l.inspectionWindows)) throw errors.validation("That's outside the times offered for inspections", { startsAt: ["Pick one of the times offered"] });
}

const linkFor = (role: "host" | "seeker", l: Pick<ExitDoc, "_id">) => (role === "host" ? `/tenant/exit-connect/${l._id}` : "/tenant/exit-connect/inspections");

export async function requestInspection(actor: Actor, listingId: string, input: z.infer<typeof exitInspectionInput>) {
  await connectDb();
  if (actor.role !== "tenant") throw errors.forbidden("Sign in with a home-seeker account to request an inspection");
  if (!actor.emailVerified) throw errors.forbidden("Please verify your email address before requesting an inspection");
  const l = (await ExitListing.findById(assertId(listingId)).lean()) as ExitDoc | null;
  if (!l || l.pausedAt || l.status === "draft") throw errors.notFound("Listing not found");
  if (l.status === "pending_landlord_approval") throw errors.conflict("Inspections open once the landlord approves this listing");
  if (!isInspectable(l.status)) throw errors.conflict("This home isn't open for inspections");
  if (l.ownerId.toString() === actor.userId) throw errors.validation("This is your own listing");
  if (await isBlockedBetween(actor.userId, l.ownerId.toString())) throw errors.forbidden("You can't contact this person");
  assertBookable(input.startsAt, l);
  await rateLimit({ bucket: "exit-inspection", limit: 15, windowSeconds: 86400 }, actor.userId);
  if (await ExitInspection.exists({ listingId: l._id, startsAt: input.startsAt, status: "confirmed" })) throw errors.conflict("Someone else is visiting at that time. Choose another.");
  try {
    const i = await ExitInspection.create({ listingId: l._id, hostId: l.ownerId, seekerId: actor.userId, startsAt: input.startsAt, note: input.note || null });
    await ExitListing.updateOne({ _id: l._id }, { $inc: { "stats.inspections": 1 } }, { timestamps: false });
    await notify({ userId: l.ownerId.toString(), type: "exit_inspection", title: `Inspection requested: ${l.title}`, body: `${actor.name.split(" ")[0]} would like to visit on ${formatDateTime(input.startsAt)}.`, link: linkFor("host", l), relatedResourceId: i._id.toString(), dedupeKey: `exit-insp:${i._id}:requested` });
    await audit(actor, "exit_inspection.requested", "ExitInspection", i._id.toString(), { listingId });
    return { inspectionId: i._id.toString(), status: i.status };
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("You already have an open inspection request for this home");
    throw e;
  }
}

export const exitInspectionActionInput = z
  .object({ action: z.enum(["confirm", "decline", "propose", "cancel", "complete", "no_show"]), startsAt: when.optional(), reason: shortText(500).optional() })
  .refine((v) => v.action !== "propose" || v.startsAt, { path: ["startsAt"], message: "Choose the new time" });

const TARGET: Record<z.infer<typeof exitInspectionActionInput>["action"], ExitInspectionStatus> = { confirm: "confirmed", decline: "declined", propose: "reschedule_proposed", cancel: "cancelled", complete: "completed", no_show: "no_show" };

export async function updateInspection(actor: Actor, id: string, input: z.infer<typeof exitInspectionActionInput>) {
  await connectDb();
  const i = await ExitInspection.findById(assertId(id)).lean();
  const l = i ? ((await ExitListing.findById(i.listingId).lean()) as ExitDoc | null) : null;
  if (!i || !l) throw errors.notFound("Inspection not found");
  // The landlord may host too: the tenant might already have moved out.
  const isLandlord = actor.role === "landlord" && l.landlordId?.toString() === actor.userId && Boolean(l.approvedAt);
  const party: InspectionParty | null = i.seekerId.toString() === actor.userId ? "seeker" : i.hostId.toString() === actor.userId || isLandlord ? "host" : null;
  if (!party) throw errors.notFound("Inspection not found");
  const to = TARGET[input.action];
  if (!INSPECTION_TRANSITIONS[i.status][to]?.includes(party)) throw errors.conflict("This inspection can't be changed that way");
  const now = new Date();
  if ((to === "completed" || to === "no_show") && i.startsAt > now) throw errors.conflict("Record this after the visit");
  if (to === "confirmed" && i.startsAt <= now) throw errors.conflict("That time has passed. Suggest a new one.");
  if ((to === "confirmed" || to === "reschedule_proposed") && !isInspectable(l.status) && l.status !== "reserved") throw errors.conflict("This home isn't open for inspections any more");
  // Hosts may offer a time outside their usual hours, but it still has to be a sensible one.
  if (to === "reschedule_proposed") assertBookable(input.startsAt!, { inspectionWindows: [] });
  const startsAt = to === "reschedule_proposed" ? input.startsAt! : i.startsAt;
  try {
    const r = await ExitInspection.updateOne(
      { _id: i._id, status: i.status, startsAt: i.startsAt },
      { $set: { status: to, startsAt, active: INSPECTION_ACTIVE.includes(to), reason: input.reason ?? null, ...(to === "confirmed" ? { confirmedAt: now, remindedAt: null } : {}), ...(to === "cancelled" ? { cancelledBy: party } : {}) } },
    );
    if (!r.modifiedCount) throw errors.conflict("This inspection just changed. Refresh and try again.");
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("Another visit is already confirmed for that time");
    throw e;
  }
  const time = formatDateTime(startsAt);
  const copy: Partial<Record<ExitInspectionStatus, [string, string]>> = {
    confirmed: ["Inspection confirmed", `${time}. ${party === "host" ? "The full address is now on your inspection page. Don't pay anything before or during the visit." : "The visitor accepted this time."}`],
    declined: ["Inspection declined", input.reason || "The host can't do that time. You can request another."],
    reschedule_proposed: ["New inspection time suggested", `How about ${time}? Accept it or cancel.`],
    cancelled: ["Inspection cancelled", input.reason || `The visit on ${formatDateTime(i.startsAt)} was cancelled.`],
    completed: ["How was the inspection?", "If you like the home, tell the listing owner you'd like to be considered."],
  };
  const c = copy[to];
  if (c) {
    const target = party === "host" ? i.seekerId : i.hostId;
    await notify({ userId: target.toString(), type: "exit_inspection", title: `${c[0]}: ${l.title}`, body: c[1], link: to === "completed" ? `/exit-connect/${l._id}` : linkFor(party === "host" ? "seeker" : "host", l), relatedResourceId: id, dedupeKey: `exit-insp:${id}:${to}:${startsAt.getTime()}` });
  }
  await audit(actor, `exit_inspection.${to}`, "ExitInspection", id, { listingId: l._id.toString(), by: party });
  return { status: to };
}

export const exitInspectionQuery = z.object({
  box: z.enum(["hosting", "visiting"]).default("visiting"),
  listingId: objectId.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export async function listInspections(actor: Actor, q: z.infer<typeof exitInspectionQuery>) {
  await connectDb();
  if (actor.role === "admin") throw errors.forbidden();
  let filter: Record<string, unknown>;
  if (actor.role === "landlord") {
    const mine = await ExitListing.find({ landlordId: actor.userId, approvedAt: { $ne: null }, ...(q.listingId ? { _id: q.listingId } : {}) }).select("_id").lean();
    filter = { listingId: { $in: mine.map((m) => m._id) } };
  } else {
    filter = q.box === "hosting" ? { hostId: actor.userId } : { seekerId: actor.userId };
    if (q.listingId) filter.listingId = q.listingId;
  }
  const visiting = actor.role === "tenant" && q.box === "visiting";
  const [rows, total] = await Promise.all([
    ExitInspection.find(filter)
      .sort({ active: -1, startsAt: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; address: { neighbourhood: string; lga: string; line1?: string | null } } | null }>("listingId", "title address")
      .populate<{ seekerId: { name: string; identityVerifiedAt?: Date | null } | null }>("seekerId", "name identityVerifiedAt")
      .lean(),
    ExitInspection.countDocuments(filter),
  ]);
  return {
    items: rows.map((r) => ({
      id: r._id.toString(),
      listing: r.listingId ? { id: r.listingId._id.toString(), title: r.listingId.title, neighbourhood: r.listingId.address.neighbourhood, lga: r.listingId.address.lga, line1: !visiting || r.status === "confirmed" ? (r.listingId.address.line1 ?? null) : null } : null,
      visitor: { name: r.seekerId?.name.split(" ")[0] ?? "Former user", identityVerified: Boolean(r.seekerId?.identityVerifiedAt) },
      startsAt: r.startsAt,
      note: r.note ?? null,
      status: r.status,
      reason: r.reason ?? null,
      past: r.startsAt <= new Date(),
    })),
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}
