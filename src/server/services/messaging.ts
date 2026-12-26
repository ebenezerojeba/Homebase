import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { objectId, shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { Block, Conversation, ExitListing, HousingGroup, Listing, Message, RoomShareListing, Tenancy, User, type IConversation } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { assertId } from "./access";
import { assertOwnAssets, assertOwnAssetsWhere } from "./assets";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
type Conv = IConversation & { _id: mongoose.Types.ObjectId };

const kindOf = (c: Pick<IConversation, "kind">) => c.kind ?? "tenancy";

/** Only participants can see a conversation. Returns NOT_FOUND otherwise. */
export async function getConversationForActor(actor: Actor, conversationId: string): Promise<Conv> {
  await connectDb();
  if (actor.role === "admin") throw errors.notFound();
  const c = await Conversation.findOne({ _id: assertId(conversationId), participantIds: new ObjectId(actor.userId) }).lean();
  if (!c) throw errors.notFound("Conversation not found");
  return c as Conv;
}

/** True if either user has blocked the other. */
export async function isBlockedBetween(a: string, b: string): Promise<boolean> {
  return Boolean(await Block.exists({ $or: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] }));
}

export async function listConversations(actor: Actor) {
  await connectDb();
  const me = new ObjectId(actor.userId);
  const convs = (await Conversation.find({ participantIds: me })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .limit(200)
    .populate<{ tenancyId: { _id: mongoose.Types.ObjectId; tenantName: string; status: string } | null }>("tenancyId", "tenantName status")
    .lean()) as unknown as (Omit<Conv, "tenancyId"> & { tenancyId: { _id: mongoose.Types.ObjectId; tenantName: string; status: string } | null })[];
  const otherIds = convs.flatMap((c) => c.participantIds.filter((p) => !p.equals(me)));
  const listingIds = convs.map((c) => c.listingId).filter((x): x is mongoose.Types.ObjectId => Boolean(x));
  const roomIds = convs.map((c) => c.roomShareId).filter((x): x is mongoose.Types.ObjectId => Boolean(x));
  const exitIds = convs.map((c) => c.exitListingId).filter((x): x is mongoose.Types.ObjectId => Boolean(x));
  const [others, listings, rooms, exits] = await Promise.all([
    User.find({ _id: { $in: otherIds } }).select("name").lean(),
    Listing.find({ _id: { $in: listingIds } }).select("title").lean(),
    RoomShareListing.find({ _id: { $in: roomIds } }).select("title").lean(),
    ExitListing.find({ _id: { $in: exitIds } }).select("title").lean(),
  ]);
  const nameOf = new Map(others.map((u) => [u._id.toString(), u.name]));
  const listingTitle = new Map(listings.map((l) => [l._id.toString(), l.title]));
  const roomTitle = new Map(rooms.map((r) => [r._id.toString(), r.title]));
  const exitTitle = new Map(exits.map((r) => [r._id.toString(), r.title]));
  const unread = await Promise.all(
    convs.map((c) => {
      const lastRead = c.readState.find((r) => r.userId.equals(me))?.lastReadAt ?? new Date(0);
      if (c.lastMessageAt && c.lastMessageAt <= lastRead) return 0;
      return Message.countDocuments({ conversationId: c._id, createdAt: { $gt: lastRead }, senderId: { $ne: me } });
    }),
  );
  return convs.map((c, i) => {
    const kind = kindOf(c);
    const othersHere = c.participantIds.filter((p) => !p.equals(me)).map((p) => nameOf.get(p.toString()) ?? "Former user");
    const context =
      kind === "tenancy"
        ? null
        : kind === "listing"
          ? listingTitle.get(c.listingId?.toString() ?? "") ?? "Listing enquiry"
          : kind === "room_share"
            ? roomTitle.get(c.roomShareId?.toString() ?? "") ?? "Room share"
            : kind === "group"
              ? c.title ?? "Housing group"
              : kind === "exit_listing"
                ? exitTitle.get(c.exitListingId?.toString() ?? "") ?? "Upcoming vacancy"
                : "Roommate match";
    return {
      _id: c._id.toString(),
      kind,
      tenancyId: c.tenancyId?._id.toString(),
      tenancyStatus: c.tenancyId?.status,
      otherPartyName: kind === "group" ? (c.title ?? "Housing group") : (othersHere[0] ?? "Unknown"),
      otherUserId: kind === "group" ? null : (c.participantIds.find((p) => !p.equals(me))?.toString() ?? null),
      tenantName: c.tenancyId?.tenantName,
      context,
      lastMessageAt: c.lastMessageAt,
      lastMessagePreview: c.lastMessagePreview,
      unread: unread[i] ?? 0,
    };
  });
}

/** Unread messages across all of the actor's conversations in one round trip (used on every page). */
export async function totalUnreadMessages(actor: Actor): Promise<number> {
  await connectDb();
  const me = new ObjectId(actor.userId);
  const [row] = await Conversation.aggregate<{ n: number }>([
    { $match: { participantIds: me, lastMessageAt: { $ne: null } } },
    {
      $project: {
        lastRead: {
          $ifNull: [{ $first: { $map: { input: { $filter: { input: "$readState", cond: { $eq: ["$$this.userId", me] } } }, in: "$$this.lastReadAt" } } }, new Date(0)],
        },
        lastMessageAt: 1,
      },
    },
    { $match: { $expr: { $gt: ["$lastMessageAt", "$lastRead"] } } },
    {
      $lookup: {
        from: "messages",
        let: { c: "$_id", r: "$lastRead" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$conversationId", "$$c"] }, { $gt: ["$createdAt", "$$r"] }, { $ne: ["$senderId", me] }] } } },
          { $count: "n" },
        ],
        as: "u",
      },
    },
    { $group: { _id: null, n: { $sum: { $ifNull: [{ $first: "$u.n" }, 0] } } } },
  ]);
  return row?.n ?? 0;
}

export const messagesQuery = z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });

/** Cursor pagination (newest first), using the (conversationId, createdAt) index. */
export async function listMessages(actor: Actor, conversationId: string, q: z.infer<typeof messagesQuery>) {
  const c = await getConversationForActor(actor, conversationId);
  const filter: Record<string, unknown> = { conversationId: c._id };
  if (q.before) filter.createdAt = { $lt: new Date(q.before) };
  const items = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(q.limit + 1).lean();
  const hasMore = items.length > q.limit;
  const page = items.slice(0, q.limit);
  // "Read" = every other participant has read up to the message.
  const otherReads = c.participantIds
    .filter((p) => p.toString() !== actor.userId)
    .map((p) => c.readState.find((r) => r.userId.equals(p))?.lastReadAt ?? null);
  const minOtherRead = otherReads.length && otherReads.every(Boolean) ? new Date(Math.min(...otherReads.map((d) => d!.getTime()))) : null;
  const senders = await User.find({ _id: { $in: [...new Set(page.map((m) => m.senderId.toString()))] } }).select("name").lean();
  const senderName = new Map(senders.map((s) => [s._id.toString(), s.name]));
  return {
    conversation: { _id: c._id.toString(), kind: kindOf(c), tenancyId: c.tenancyId?.toString() ?? null, group: kindOf(c) === "group" },
    messages: page.reverse().map((m) => ({
      _id: m._id.toString(),
      senderId: m.senderId.toString(),
      senderName: senderName.get(m.senderId.toString())?.split(" ")[0] ?? "Former user",
      mine: m.senderId.toString() === actor.userId,
      body: m.body,
      attachmentAssetIds: m.attachmentAssetIds.map(String),
      createdAt: m.createdAt,
      readByOther: Boolean(minOtherRead && m.createdAt <= minOtherRead),
    })),
    hasMore,
    nextBefore: hasMore ? page[0]?.createdAt.toISOString() : null,
  };
}

export const sendMessageSchema = z
  .object({
    body: shortText(4000).default(""),
    attachmentAssetIds: z.array(objectId).max(4).default([]),
    clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  })
  .refine((v) => v.body.trim().length > 0 || v.attachmentAssetIds.length > 0, { message: "Write a message or attach a file", path: ["body"] });

async function assertConversationOpen(actor: Actor, c: Conv) {
  const kind = kindOf(c);
  if (kind === "tenancy") {
    const tenancy = await Tenancy.findById(c.tenancyId).select("status").lean();
    if (!tenancy || tenancy.status === "cancelled") throw errors.conflict("This conversation is closed");
    return;
  }
  if (kind === "group") {
    const g = await HousingGroup.findOne({ _id: c.groupId, memberIds: new ObjectId(actor.userId), status: "active" }).select("_id").lean();
    if (!g) throw errors.conflict("This group is closed");
    return;
  }
  const other = c.participantIds.find((p) => p.toString() !== actor.userId);
  if (other && (await isBlockedBetween(actor.userId, other.toString()))) throw errors.forbidden("You can't message this person");
  if (kind === "listing") {
    const l = await Listing.findById(c.listingId).select("status").lean();
    if (!l || l.status === "removed") throw errors.conflict("This listing is no longer available");
  }
  if (kind === "exit_listing") {
    const l = await ExitListing.findById(c.exitListingId).select("status moderation").lean();
    if (!l || (l.status === "withdrawn" && l.moderation?.at)) throw errors.conflict("Homebase removed this listing, so the conversation is closed");
  }
}

export async function sendMessage(actor: Actor, conversationId: string, input: z.infer<typeof sendMessageSchema>) {
  const c = await getConversationForActor(actor, conversationId);
  await assertConversationOpen(actor, c);
  const attachments =
    kindOf(c) === "tenancy"
      ? await assertOwnAssets(actor, input.attachmentAssetIds, c.tenancyId!.toString(), ["message_attachment"])
      : await assertOwnAssetsWhere(actor, input.attachmentAssetIds, { conversationId: c._id }, ["chat_image"]);
  let message;
  try {
    message = await Message.create({ conversationId: c._id, senderId: actor.userId, body: input.body.trim(), attachmentAssetIds: attachments, clientId: input.clientId ?? null });
  } catch (e) {
    if (isDuplicateKeyError(e) && input.clientId) {
      const existing = await Message.findOne({ conversationId: c._id, senderId: actor.userId, clientId: input.clientId }).lean();
      if (existing) return existing; // retried send
    }
    throw e;
  }
  const preview = input.body.trim().slice(0, 140) || "📷 Photo";
  await Conversation.updateOne({ _id: c._id }, { $set: { lastMessageAt: message.createdAt, lastMessagePreview: preview } });
  await markConversationRead(actor, conversationId);
  const recipients = c.participantIds.filter((p) => p.toString() !== actor.userId);
  const users = await User.find({ _id: { $in: recipients } }).select("role").lean();
  // At most one "new message" notification per conversation per recipient per hour.
  const hourBucket = Math.floor(Date.now() / 3600_000);
  for (const u of users) {
    await notify({
      userId: u._id.toString(),
      type: "message_received",
      title: `New message from ${actor.name}`,
      body: preview,
      link: `/${u.role}/messages/${c._id}`,
      dedupeKey: `message:${c._id}:${u._id}:${hourBucket}`,
    });
  }
  return message.toObject();
}

export async function markConversationRead(actor: Actor, conversationId: string) {
  const c = await getConversationForActor(actor, conversationId);
  const me = new ObjectId(actor.userId);
  const now = new Date();
  const res = await Conversation.updateOne({ _id: c._id, "readState.userId": me }, { $set: { "readState.$.lastReadAt": now } });
  if (res.matchedCount === 0) await Conversation.updateOne({ _id: c._id }, { $push: { readState: { userId: me, lastReadAt: now } } });
}

export async function conversationForTenancy(actor: Actor, tenancyId: string) {
  await connectDb();
  const c = await Conversation.findOne({ tenancyId: assertId(tenancyId), participantIds: new ObjectId(actor.userId) }).select("_id").lean();
  return c?._id.toString() ?? null;
}

/* ---------------- Marketplace conversations ---------------- */

export const NEW_CONVERSATIONS_PER_DAY = 20;

/** Seeker → landlord about a listing. One thread per seeker per listing; rate limited; blocks respected. */
export async function startListingEnquiry(actor: Actor, listingId: string, body: string) {
  await connectDb();
  if (actor.role !== "tenant") throw errors.forbidden("Sign in with a home-seeker account to contact landlords");
  if (!actor.emailVerified) throw errors.forbidden("Please verify your email address before contacting landlords");
  const l = await Listing.findOne({ _id: assertId(listingId), status: "published" }).select("landlordId title").lean();
  if (!l) throw errors.notFound("Listing not found");
  if (await isBlockedBetween(actor.userId, l.landlordId.toString())) throw errors.forbidden("You can't contact this landlord");
  const existing = await Conversation.findOne({ kind: "listing", listingId: l._id, initiatorId: actor.userId }).select("_id").lean();
  let id = existing?._id.toString();
  if (!id) {
    await rateLimit({ bucket: "new-conversation", limit: NEW_CONVERSATIONS_PER_DAY, windowSeconds: 86400 }, actor.userId);
    try {
      const c = await Conversation.create({
        kind: "listing",
        listingId: l._id,
        landlordId: l.landlordId,
        initiatorId: actor.userId,
        participantIds: [new ObjectId(actor.userId), l.landlordId],
        readState: [],
      });
      id = c._id.toString();
      await Listing.updateOne({ _id: l._id }, { $inc: { "stats.enquiries": 1 } });
      await notify({
        userId: l.landlordId.toString(),
        type: "listing_enquiry",
        title: `New enquiry: ${l.title}`,
        body: `${actor.name} sent a message about your listing.`,
        link: `/landlord/messages/${id}`,
        dedupeKey: `enquiry:${id}`,
      });
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e;
      id = (await Conversation.findOne({ kind: "listing", listingId: l._id, initiatorId: actor.userId }).select("_id").lean())!._id.toString();
    }
  }
  if (body.trim()) await sendMessage(actor, id, sendMessageSchema.parse({ body }));
  return { conversationId: id };
}

/** Two-party chat created by the system after a mutual roommate acceptance or an accepted room application. */
export async function ensurePairConversation(kind: "roommate" | "room_share", a: string, b: string, extra: { roomShareId?: string; initiatorId?: string } = {}) {
  await connectDb();
  if (kind === "roommate") {
    const pairKey = [a, b].sort().join(":");
    const found = await Conversation.findOne({ kind, pairKey }).select("_id").lean();
    if (found) return found._id.toString();
    try {
      return (await Conversation.create({ kind, pairKey, participantIds: [new ObjectId(a), new ObjectId(b)], readState: [] }))._id.toString();
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e;
      return (await Conversation.findOne({ kind, pairKey }).select("_id").lean())!._id.toString();
    }
  }
  const filter = { kind, roomShareId: new ObjectId(extra.roomShareId!), initiatorId: new ObjectId(extra.initiatorId!) };
  const found = await Conversation.findOne(filter).select("_id").lean();
  if (found) return found._id.toString();
  try {
    return (await Conversation.create({ ...filter, participantIds: [new ObjectId(a), new ObjectId(b)], readState: [] }))._id.toString();
  } catch (e) {
    if (!isDuplicateKeyError(e)) throw e;
    return (await Conversation.findOne(filter).select("_id").lean())!._id.toString();
  }
}

/** One chat per pair of people per ExitConnect listing (seeker and outgoing tenant, or landlord and applicant). */
export async function ensureExitConversation(exitListingId: string, initiatorId: string, otherId: string) {
  await connectDb();
  const filter = { kind: "exit_listing" as const, exitListingId: new ObjectId(exitListingId), pairKey: [initiatorId, otherId].sort().join(":") };
  const found = await Conversation.findOne(filter).select("_id").lean();
  if (found) return found._id.toString();
  try {
    return (await Conversation.create({ ...filter, initiatorId, participantIds: [new ObjectId(initiatorId), new ObjectId(otherId)], readState: [] }))._id.toString();
  } catch (e) {
    if (!isDuplicateKeyError(e)) throw e;
    return (await Conversation.findOne(filter).select("_id").lean())!._id.toString();
  }
}
