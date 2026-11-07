import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { formatDateTime } from "@/lib/dates";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { objectId, shortText } from "@/lib/validation";
import { connectDb, withTransaction } from "@/server/db";
import { Listing, ListingApplication, ViewingBooking, ViewingSlot, type ViewingStatus } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { assertId } from "./access";
import { audit } from "./audit";
import { isBlockedBetween } from "./messaging";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
const opt = (s: mongoose.ClientSession | null) => ({ session: s ?? undefined });

/* ---------------- Landlord availability ---------------- */

export const slotsInput = z.object({
  /** ISO datetimes (with offset) for each slot start. */
  starts: z.array(z.string().datetime({ offset: true })).min(1).max(60),
  durationMinutes: z.number().int().min(10).max(240).default(30),
});

export async function addSlots(actor: Actor, listingId: string, input: z.infer<typeof slotsInput>) {
  if (actor.role !== "landlord") throw errors.forbidden();
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(listingId), landlordId: actor.userId, status: { $in: ["draft", "pending_review", "published", "paused"] } }).select("_id").lean();
  if (!l) throw errors.notFound("Listing not found");
  const now = Date.now();
  let created = 0;
  for (const s of input.starts) {
    const startsAt = new Date(s);
    if (startsAt.getTime() < now + 30 * 60_000) continue; // at least 30 minutes ahead
    try {
      await ViewingSlot.create({ listingId: l._id, landlordId: actor.userId, startsAt, durationMinutes: input.durationMinutes });
      created++;
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e;
    }
  }
  return { created };
}

export async function cancelSlot(actor: Actor, slotId: string) {
  await connectDb();
  const slot = await ViewingSlot.findOne({ _id: assertId(slotId), landlordId: actor.userId, status: "open" }).lean();
  if (!slot) throw errors.notFound();
  const booking = await ViewingBooking.findOne({ slotId: slot._id, active: true }).lean();
  if (booking) await updateBooking(actor, booking._id.toString(), { action: "cancel", reason: "The landlord withdrew this time slot" });
  await ViewingSlot.updateOne({ _id: slot._id }, { $set: { status: "cancelled" } });
}

/** Open future slots with no active booking (what seekers can pick from). */
export async function availableSlots(listingId: string) {
  await connectDb();
  const slots = await ViewingSlot.find({ listingId: assertId(listingId), status: "open", startsAt: { $gt: new Date(Date.now() + 15 * 60_000) } })
    .sort({ startsAt: 1 })
    .limit(60)
    .lean();
  const taken = new Set((await ViewingBooking.find({ slotId: { $in: slots.map((s) => s._id) }, active: true }).select("slotId").lean()).map((b) => b.slotId.toString()));
  return slots.filter((s) => !taken.has(s._id.toString())).map((s) => ({ id: s._id.toString(), startsAt: s.startsAt, durationMinutes: s.durationMinutes }));
}

/* ---------------- Booking ---------------- */

export const bookInput = z.object({ slotId: objectId, note: shortText(1000).optional(), rescheduleFromId: objectId.optional() });

export async function bookViewing(actor: Actor, input: z.infer<typeof bookInput>) {
  if (actor.role !== "tenant") throw errors.forbidden("Sign in with a home-seeker account to book inspections");
  if (!actor.emailVerified) throw errors.forbidden("Please verify your email address before booking inspections");
  await connectDb();
  const slot = await ViewingSlot.findOne({ _id: assertId(input.slotId), status: "open", startsAt: { $gt: new Date() } }).lean();
  if (!slot) throw errors.notFound("That time is no longer available");
  const listing = await Listing.findOne({ _id: slot.listingId, status: "published" }).select("title landlordId").lean();
  if (!listing) throw errors.notFound("Listing not found");
  if (await isBlockedBetween(actor.userId, listing.landlordId.toString())) throw errors.forbidden("You can't book with this landlord");
  try {
    return await withTransaction(async (session) => {
      let previous = null;
      if (input.rescheduleFromId) {
        previous = await ViewingBooking.findOneAndUpdate(
          { _id: input.rescheduleFromId, seekerId: actor.userId, listingId: listing._id, active: true },
          { $set: { status: "cancelled", active: false, cancelledBy: "seeker", reason: "Rescheduled" }, $push: { history: { status: "cancelled", at: new Date(), by: actor.userId, note: "Rescheduled" } } },
          { returnDocument: "after", ...opt(session) },
        ).lean();
        if (!previous) throw errors.notFound("Booking to reschedule not found");
      }
      const [b] = await ViewingBooking.create(
        [
          {
            slotId: slot._id,
            listingId: listing._id,
            landlordId: listing.landlordId,
            seekerId: actor.userId,
            startsAt: slot.startsAt,
            note: input.note ?? null,
            rescheduledFromId: previous?._id ?? null,
            history: [{ status: "requested", at: new Date(), by: actor.userId }],
          },
        ],
        opt(session),
      );
      await Listing.updateOne({ _id: listing._id }, { $inc: { "stats.viewings": 1 } }, opt(session));
      await notify(
        {
          userId: listing.landlordId.toString(),
          type: "viewing_update",
          title: previous ? `Inspection rescheduled: ${listing.title}` : `Inspection request: ${listing.title}`,
          body: `${actor.name} would like to inspect on ${formatDateTime(slot.startsAt)}. Confirm or decline.`,
          link: "/landlord/viewings",
          dedupeKey: `viewing_req:${b!._id}`,
        },
        session,
      );
      return b!.toObject();
    });
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("That time was just taken, or you already have an inspection booked for this home");
    throw e;
  }
}

export const updateBookingInput = z.object({
  action: z.enum(["confirm", "decline", "cancel", "complete", "no_show"]),
  reason: shortText(500).optional(),
  outcome: shortText(1000).optional(),
});

export async function updateBooking(actor: Actor, id: string, input: z.infer<typeof updateBookingInput>) {
  await connectDb();
  const b = await ViewingBooking.findOne({ _id: assertId(id), $or: [{ seekerId: actor.userId }, { landlordId: actor.userId }] }).lean();
  if (!b) throw errors.notFound("Booking not found");
  const isLandlord = b.landlordId.toString() === actor.userId;
  const allowed: Record<string, { from: ViewingStatus[]; to: ViewingStatus; landlordOnly?: boolean }> = {
    confirm: { from: ["requested"], to: "confirmed", landlordOnly: true },
    decline: { from: ["requested"], to: "declined", landlordOnly: true },
    cancel: { from: ["requested", "confirmed"], to: "cancelled" },
    complete: { from: ["confirmed"], to: "completed", landlordOnly: true },
    no_show: { from: ["confirmed"], to: "no_show", landlordOnly: true },
  };
  const rule = allowed[input.action]!;
  if (rule.landlordOnly && !isLandlord) throw errors.forbidden();
  if (!rule.from.includes(b.status)) throw errors.conflict(`This inspection is already ${b.status.replace("_", " ")}`);
  if ((input.action === "complete" || input.action === "no_show") && b.startsAt > new Date()) throw errors.conflict("You can record the outcome after the inspection time");
  const active = rule.to === "requested" || rule.to === "confirmed";
  const res = await ViewingBooking.updateOne(
    { _id: b._id, status: b.status },
    {
      $set: {
        status: rule.to,
        active,
        ...(input.action === "cancel" ? { cancelledBy: isLandlord ? "landlord" : "seeker", reason: input.reason ?? null } : {}),
        ...(input.action === "decline" ? { reason: input.reason ?? null } : {}),
        ...(input.outcome ? { outcome: input.outcome } : {}),
      },
      $push: { history: { status: rule.to, at: new Date(), by: actor.userId, note: input.reason ?? input.outcome ?? null } },
    },
  );
  if (res.modifiedCount !== 1) throw errors.conflict("This inspection was just updated. Please refresh.");
  const listing = await Listing.findById(b.listingId).select("title").lean();
  const recipient = isLandlord ? b.seekerId.toString() : b.landlordId.toString();
  const words: Record<string, string> = { confirm: "confirmed", decline: "declined", cancel: "cancelled", complete: "marked completed", no_show: "marked as missed" };
  if (input.action !== "complete" && input.action !== "no_show") {
    await notify({
      userId: recipient,
      type: "viewing_update",
      title: `Inspection ${words[input.action]}: ${listing?.title ?? "listing"}`,
      body: `${formatDateTime(b.startsAt)}${input.reason ? ` — ${input.reason}` : ""}${input.action === "confirm" ? ". The full address is now on the listing page." : ""}`,
      link: isLandlord ? "/tenant/viewings" : "/landlord/viewings",
      dedupeKey: `viewing:${b._id}:${input.action}`,
    });
  }
  await audit(actor, `viewing.${input.action}`, "ViewingBooking", b._id.toString());
  return { status: rule.to };
}

export async function myViewings(actor: Actor) {
  await connectDb();
  const filter = actor.role === "landlord" ? { landlordId: actor.userId } : { seekerId: actor.userId };
  return ViewingBooking.find(filter)
    .sort({ startsAt: -1 })
    .limit(200)
    .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; address: { neighbourhood: string; city: string } } }>("listingId", "title address")
    .populate<{ seekerId: { _id: mongoose.Types.ObjectId; name: string } }>("seekerId", "name")
    .lean();
}

export async function landlordSlots(actor: Actor, listingId: string) {
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(listingId), landlordId: actor.userId }).select("_id").lean();
  if (!l) throw errors.notFound();
  const slots = await ViewingSlot.find({ listingId: l._id, status: "open", startsAt: { $gt: new Date() } }).sort({ startsAt: 1 }).limit(100).lean();
  const bookings = await ViewingBooking.find({ slotId: { $in: slots.map((s) => s._id) }, active: true }).select("slotId status").lean();
  const by = new Map(bookings.map((b) => [b.slotId.toString(), b.status]));
  return slots.map((s) => ({ id: s._id.toString(), startsAt: s.startsAt, durationMinutes: s.durationMinutes, booking: by.get(s._id.toString()) ?? null }));
}

/** Reminders ~24h before confirmed inspections (idempotent per booking). */
export async function sendViewingReminders(now = new Date()) {
  await connectDb();
  const soon = await ViewingBooking.find({ status: "confirmed", startsAt: { $gt: now, $lte: new Date(now.getTime() + 36 * 3600_000) } })
    .populate<{ listingId: { title: string } }>("listingId", "title")
    .limit(500)
    .lean();
  for (const b of soon) {
    for (const [who, link] of [[b.seekerId, "/tenant/viewings"], [b.landlordId, "/landlord/viewings"]] as const) {
      await notify({
        userId: who.toString(),
        type: "viewing_reminder",
        title: `Inspection tomorrow: ${b.listingId?.title ?? "listing"}`,
        body: `Reminder: inspection at ${formatDateTime(b.startsAt)}. If plans change, cancel in the app so the other person knows.`,
        link,
        dedupeKey: `viewing_reminder:${b._id}:${who}`,
      });
    }
  }
  return soon.length;
}

/* ---------------- Housing applications ---------------- */

export const applicationInput = z.object({
  listingId: objectId,
  message: z.string().trim().min(20, "Tell the landlord a little about yourself").max(2000),
  moveInDate: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Choose a date"),
  occupants: z.number().int().min(1).max(20),
  occupation: shortText(120).optional(),
});

export async function applyForListing(actor: Actor, input: z.infer<typeof applicationInput>) {
  if (actor.role !== "tenant") throw errors.forbidden("Sign in with a home-seeker account to apply");
  if (!actor.emailVerified) throw errors.forbidden("Please verify your email address before applying");
  await connectDb();
  const l = await Listing.findOne({ _id: input.listingId, status: "published" }).select("title landlordId").lean();
  if (!l) throw errors.notFound("Listing not found");
  if (await isBlockedBetween(actor.userId, l.landlordId.toString())) throw errors.forbidden("You can't apply to this landlord");
  try {
    const a = await ListingApplication.create({
      listingId: l._id,
      landlordId: l.landlordId,
      applicantId: actor.userId,
      message: input.message,
      moveInDate: new Date(input.moveInDate),
      occupants: input.occupants,
      occupation: input.occupation ?? null,
    });
    await Listing.updateOne({ _id: l._id }, { $inc: { "stats.applications": 1 } });
    await notify({
      userId: l.landlordId.toString(),
      type: "application_update",
      title: `New application: ${l.title}`,
      body: `${actor.name} applied to rent this home.`,
      link: "/landlord/applications",
      dedupeKey: `application:${a._id}`,
    });
    return a.toObject();
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("You already have an application for this home");
    throw e;
  }
}

export const decideApplicationInput = z.object({ action: z.enum(["reviewing", "accept", "decline", "withdraw"]), note: shortText(1000).optional() });

export async function decideApplication(actor: Actor, id: string, input: z.infer<typeof decideApplicationInput>) {
  await connectDb();
  const a = await ListingApplication.findOne({ _id: assertId(id), $or: [{ landlordId: actor.userId }, { applicantId: actor.userId }], active: true }).lean();
  if (!a) throw errors.notFound("Application not found");
  const isLandlord = a.landlordId.toString() === actor.userId;
  if (input.action === "withdraw" ? isLandlord : !isLandlord) throw errors.forbidden();
  const status = { reviewing: "reviewing", accept: "accepted", decline: "declined", withdraw: "withdrawn" }[input.action] as "reviewing" | "accepted" | "declined" | "withdrawn";
  const active = status === "reviewing";
  await ListingApplication.updateOne({ _id: a._id }, { $set: { status, active, decisionNote: input.note ?? null, ...(active ? {} : { decidedAt: new Date() }) } });
  const l = await Listing.findById(a.listingId).select("title").lean();
  await notify({
    userId: isLandlord ? a.applicantId.toString() : a.landlordId.toString(),
    type: "application_update",
    title: `Application ${status}: ${l?.title ?? "listing"}`,
    body: input.note ?? (status === "accepted" ? "The landlord will contact you about next steps. Never pay before inspecting the home." : "See your applications for details."),
    link: isLandlord ? "/tenant/applications" : "/landlord/applications",
    dedupeKey: `application:${a._id}:${status}`,
  });
  await audit(actor, `application.${status}`, "ListingApplication", a._id.toString());
  return { status };
}

export async function myApplications(actor: Actor) {
  await connectDb();
  const filter = actor.role === "landlord" ? { landlordId: actor.userId } : { applicantId: actor.userId };
  return ListingApplication.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate<{ listingId: { _id: mongoose.Types.ObjectId; title: string; address: { neighbourhood: string; city: string } } }>("listingId", "title address")
    .populate<{ applicantId: { _id: mongoose.Types.ObjectId; name: string } }>("applicantId", "name")
    .lean();
}

void ObjectId;
