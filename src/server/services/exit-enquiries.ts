import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { parseISODate, todayInBusinessTz } from "@/lib/dates";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { acceptsEnquiries } from "@/lib/exit-connect";
import { isoDate, objectId, requiredText, shortText } from "@/lib/validation";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { connectDb, withTransaction } from "@/server/db";
import { ExitEnquiry, ExitListing, User } from "@/server/models";
import { assertId } from "./access";
import { audit } from "./audit";
import { cancelOpenInspections, notifyInterested, transition, type ExitDoc } from "./exit-listings";
import { NEW_CONVERSATIONS_PER_DAY, ensureExitConversation, isBlockedBetween, sendMessage, sendMessageSchema } from "./messaging";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;

export const exitEnquiryInput = z.object({
  message: requiredText(1500, "Write a message"),
  interested: z.boolean().default(false),
  moveInDate: isoDate.optional(),
  occupants: z.number().int().min(1).max(20).optional(),
});

/** Ask a question or put yourself forward. One enquiry per person per listing; more messages go to the same chat. */
export async function createExitEnquiry(actor: Actor, listingId: string, input: z.infer<typeof exitEnquiryInput>) {
  await connectDb();
  if (actor.role !== "tenant") throw errors.forbidden("Sign in with a home-seeker account to contact the listing owner");
  if (!actor.emailVerified) throw errors.forbidden("Please verify your email address before sending a message");
  const l = (await ExitListing.findById(assertId(listingId)).lean()) as ExitDoc | null;
  if (!l || l.pausedAt || !acceptsEnquiries(l.status)) throw errors.notFound("This listing isn't taking enquiries right now");
  if (l.ownerId.toString() === actor.userId) throw errors.validation("This is your own listing");
  if (await isBlockedBetween(actor.userId, l.ownerId.toString())) throw errors.forbidden("You can't contact this person");
  if (input.moveInDate && parseISODate(input.moveInDate) < todayInBusinessTz()) throw errors.validation("Choose a future move-in date", { moveInDate: ["This date has passed"] });

  const details = { ...(input.interested ? { interested: true } : {}), ...(input.moveInDate ? { moveInDate: parseISODate(input.moveInDate) } : {}), ...(input.occupants ? { occupants: input.occupants } : {}) };
  const existing = await ExitEnquiry.findOne({ listingId: l._id, seekerId: actor.userId, active: true }).lean();
  if (!existing) await rateLimit({ bucket: "new-conversation", limit: NEW_CONVERSATIONS_PER_DAY, windowSeconds: 86400 }, actor.userId);
  const conversationId = await ensureExitConversation(listingId, actor.userId, l.ownerId.toString());
  let enquiryId = existing?._id.toString();
  let isNew = false;
  if (existing) {
    await ExitEnquiry.updateOne({ _id: existing._id }, { $set: details });
  } else {
    try {
      const e = await ExitEnquiry.create({ listingId: l._id, ownerId: l.ownerId, seekerId: actor.userId, message: input.message, conversationId, ...details });
      enquiryId = e._id.toString();
      isNew = true;
      await ExitListing.updateOne({ _id: l._id }, { $inc: { "stats.enquiries": 1 } }, { timestamps: false });
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e; // a double click: the first request already created it
      enquiryId = (await ExitEnquiry.findOne({ listingId: l._id, seekerId: actor.userId, active: true }).select("_id").lean())?._id.toString();
    }
  }
  await sendMessage(actor, conversationId, sendMessageSchema.parse({ body: input.message }));
  const becameInterested = input.interested && !existing?.interested;
  const first = actor.name.split(" ")[0]!;
  if (isNew || becameInterested) {
    await notify({ userId: l.ownerId.toString(), type: "exit_enquiry", title: becameInterested ? `New interested tenant: ${l.title}` : `New enquiry: ${l.title}`, body: becameInterested ? `${first} would like to be considered as the next tenant.` : `${first} asked about your listing.`, link: `/tenant/exit-connect/${l._id}`, relatedResourceId: enquiryId ?? null, dedupeKey: `exit-enquiry:${enquiryId}:${becameInterested ? "interested" : "new"}` });
    if (becameInterested && l.landlordId && l.status !== "pending_landlord_approval") {
      await notify({ userId: l.landlordId.toString(), type: "exit_enquiry", title: `New interested tenant: ${l.title}`, body: `${first} would like to be considered as the next tenant. The decision is yours.`, link: `/landlord/exit-connect/${l._id}`, relatedResourceId: enquiryId ?? null, dedupeKey: `exit-enquiry-ll:${enquiryId}` });
    }
  }
  return { enquiryId, conversationId };
}

export const exitEnquiryQuery = z.object({
  box: z.enum(["received", "sent"]).default("received"),
  listingId: objectId.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/**
 * Owners see everyone who wrote to them. Landlords see only people who asked to be considered as the next
 * tenant, on listings they approved. Nobody gets contact details.
 */
export async function listExitEnquiries(actor: Actor, q: z.infer<typeof exitEnquiryQuery>) {
  await connectDb();
  if (actor.role === "admin") throw errors.forbidden();
  let filter: Record<string, unknown>;
  if (actor.role === "landlord") {
    const mine = await ExitListing.find({ landlordId: actor.userId, approvedAt: { $ne: null }, ...(q.listingId ? { _id: q.listingId } : {}) }).select("_id").lean();
    filter = { listingId: { $in: mine.map((m) => m._id) }, interested: true };
  } else {
    filter = q.box === "sent" ? { seekerId: actor.userId } : { ownerId: actor.userId };
    if (q.listingId) filter.listingId = q.listingId;
  }
  const [rows, total] = await Promise.all([
    ExitEnquiry.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; status: string; approvalLevel: string } | null }>("listingId", "title status approvalLevel")
      .populate<{ seekerId: { _id: mongoose.Types.ObjectId; name: string; identityVerifiedAt?: Date | null; phoneVerifiedAt?: Date | null } | null }>("seekerId", "name identityVerifiedAt phoneVerifiedAt")
      .lean(),
    ExitEnquiry.countDocuments(filter),
  ]);
  return {
    items: rows.map((r) => ({
      id: r._id.toString(),
      listing: r.listingId ? { id: r.listingId._id.toString(), title: r.listingId.title, status: r.listingId.status, approvalLevel: r.listingId.approvalLevel } : null,
      seeker: { name: r.seekerId?.name.split(" ")[0] ?? "Former user", identityVerified: Boolean(r.seekerId?.identityVerifiedAt), phoneVerified: Boolean(r.seekerId?.phoneVerifiedAt) },
      message: r.message,
      interested: r.interested,
      moveInDate: r.moveInDate ?? null,
      occupants: r.occupants ?? null,
      status: r.status,
      active: r.active,
      decisionNote: r.decisionNote ?? null,
      // The owner's chat is private to the owner and the seeker.
      conversationId: actor.role === "tenant" ? (r.conversationId?.toString() ?? null) : null,
      createdAt: r.createdAt,
    })),
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

export const exitEnquiryActionInput = z.object({ action: z.enum(["shortlist", "approve", "decline", "withdraw"]), note: shortText(1000).optional() });

/** The outgoing tenant may recommend or decline. Only the landlord may choose the next tenant. */
export async function updateExitEnquiry(actor: Actor, id: string, input: z.infer<typeof exitEnquiryActionInput>) {
  await connectDb();
  const e = await ExitEnquiry.findById(assertId(id)).lean();
  const l = e ? ((await ExitListing.findById(e.listingId).lean()) as ExitDoc | null) : null;
  if (!e || !l) throw errors.notFound("Enquiry not found");
  const isSeeker = e.seekerId.toString() === actor.userId;
  const isOwner = l.ownerId.toString() === actor.userId;
  const isLandlord = actor.role === "landlord" && l.landlordId?.toString() === actor.userId && Boolean(l.approvedAt) && e.interested;
  if (!isSeeker && !isOwner && !isLandlord) throw errors.notFound("Enquiry not found");
  if (!e.active) throw errors.conflict("This enquiry is closed");
  const now = new Date();
  const first = async () => (await User.findById(e.seekerId).select("name").lean())?.name.split(" ")[0] ?? "Someone";
  const set = (status: string, extra: Record<string, unknown> = {}) => ExitEnquiry.updateOne({ _id: e._id, active: true, status: e.status }, { $set: { status, decidedAt: now, decisionNote: input.note ?? null, ...extra } });

  if (input.action === "withdraw") {
    if (!isSeeker) throw errors.forbidden();
    if (e.status === "approved") {
      // The chosen tenant changed their mind, so the home opens up again.
      await transition(l, "active", "system", { reservedForId: null, reservedAt: null });
      if (l.landlordId) await notify({ userId: l.landlordId.toString(), type: "exit_enquiry", title: `Chosen tenant withdrew: ${l.title}`, body: "The home is open to other people again.", link: `/landlord/exit-connect/${l._id}`, dedupeKey: `exit-withdrew:${e._id}` });
    }
    await set("withdrawn", { active: false });
  } else if (input.action === "shortlist") {
    if (!isOwner) throw errors.forbidden("Only the outgoing tenant recommends people");
    if (!e.interested) throw errors.conflict("This person only asked a question");
    if (e.status !== "new") throw errors.conflict("Already answered");
    await set("shortlisted");
    if (l.landlordId && l.approvedAt) await notify({ userId: l.landlordId.toString(), type: "exit_enquiry", title: `Recommended tenant: ${l.title}`, body: `Your tenant recommends ${await first()}. The decision is yours.`, link: `/landlord/exit-connect/${l._id}`, dedupeKey: `exit-shortlist:${e._id}` });
  } else if (input.action === "decline") {
    if (isSeeker) throw errors.forbidden();
    if (e.status === "approved") throw errors.conflict("End the reservation first");
    await set("declined", { active: false });
    await notify({ userId: e.seekerId.toString(), type: "exit_enquiry", title: `Not selected: ${l.title}`, body: input.note || "You weren't selected for this home. Your other enquiries aren't affected.", link: `/exit-connect/${l._id}`, dedupeKey: `exit-enq-decided:${e._id}` });
  } else {
    if (!isLandlord) throw errors.forbidden("Only the landlord can choose the next tenant");
    await withTransaction(async (session) => {
      await transition(l, "reserved", "landlord", { reservedForId: e.seekerId, reservedAt: now }, session);
      const r = await ExitEnquiry.updateOne({ _id: e._id, active: true, status: { $in: ["new", "shortlisted"] } }, { $set: { status: "approved", decidedAt: now, decisionNote: input.note ?? null } }, { session: session ?? undefined });
      if (!r.modifiedCount) throw errors.conflict("This enquiry was already answered");
    });
    await cancelOpenInspections(l._id, "The landlord has chosen a tenant for this home.", e.seekerId.toString());
    await notify({ userId: e.seekerId.toString(), type: "exit_enquiry", title: `The landlord chose you: ${l.title}`, body: "Agree the tenancy and any payment with the landlord directly, in writing. Never pay the outgoing tenant.", link: `/exit-connect/${l._id}`, dedupeKey: `exit-enq-decided:${e._id}` });
    await notify({ userId: l.ownerId.toString(), type: "exit_listing_update", title: `Reserved: ${l.title}`, body: `The landlord chose ${await first()} as the next tenant.`, link: `/tenant/exit-connect/${l._id}`, dedupeKey: `exit-reserved-owner:${e._id}` });
    await notifyInterested(l, `reserved:${e._id}`, `Reserved: ${l.title}`, "The landlord has chosen someone for this home. We'll tell you if it becomes available again.", [e.seekerId.toString()]);
  }
  await audit(actor, `exit_enquiry.${input.action}`, "ExitEnquiry", id, { listingId: l._id.toString(), by: isLandlord ? "landlord" : isOwner ? "owner" : "seeker" });
  return { ok: true };
}

/** Lets a landlord talk to someone who asked to be considered, in a chat separate from the outgoing tenant's. */
export async function messageApplicant(actor: Actor, enquiryId: string) {
  await connectDb();
  const e = await ExitEnquiry.findOne({ _id: assertId(enquiryId), interested: true }).lean();
  const l = e ? await ExitListing.findOne({ _id: e.listingId, landlordId: new ObjectId(actor.userId), approvedAt: { $ne: null } }).select("_id").lean() : null;
  if (actor.role !== "landlord" || !e || !l) throw errors.notFound("Enquiry not found");
  if (await isBlockedBetween(actor.userId, e.seekerId.toString())) throw errors.forbidden("You can't message this person");
  return { conversationId: await ensureExitConversation(l._id.toString(), actor.userId, e.seekerId.toString()) };
}
