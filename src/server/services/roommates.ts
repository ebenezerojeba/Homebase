import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { LISTING_CATEGORIES } from "@/lib/marketplace";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { LAUNCH_STATES, NOT_IN_LAUNCH_AREA, isLaunchState } from "@/lib/launch";
import { matchRoommates, type MatchProfile } from "@/lib/roommate-match";
import { isoDate, objectId, requiredText, shortText } from "@/lib/validation";
import { parseISODate } from "@/lib/dates";
import { connectDb } from "@/server/db";
import {
  Block,
  Conversation,
  HousingGroup,
  Institution,
  RoommateConnection,
  RoommateProfile,
  RoomShareApplication,
  RoomShareListing,
  User,
  type IRoommateProfile,
} from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { assertId } from "./access";
import { audit } from "./audit";
import { imageUrls } from "./listings";
import { ensurePairConversation, isBlockedBetween } from "./messaging";
import { notify } from "./notifications";

const { ObjectId } = mongoose.Types;
type Profile = IRoommateProfile & { _id: mongoose.Types.ObjectId };

function requireSeeker(actor: Actor) {
  if (actor.role !== "tenant") throw errors.forbidden("Roommate and room-sharing features are for home-seeker accounts");
}

async function blockedIds(userId: string): Promise<Set<string>> {
  const rows = await Block.find({ $or: [{ blockerId: userId }, { blockedId: userId }] }).select("blockerId blockedId").lean();
  return new Set(rows.map((r) => (r.blockerId.toString() === userId ? r.blockedId.toString() : r.blockerId.toString())));
}

/* ============================== Profiles ============================== */

export const roommateProfileInput = z
  .object({
    displayName: requiredText(40, "Enter the name others will see"),
    discoverable: z.boolean(),
    visibleFields: z.object({ institution: z.boolean(), occupation: z.boolean(), budget: z.boolean(), bio: z.boolean() }),
    occupation: z.enum(["student", "professional", "other"]),
    institutionId: objectId.nullable().optional(),
    campus: shortText(80).optional(),
    preferredAreas: z.array(z.string().trim().min(2).max(60)).max(10).default([]),
    commuteZoneIds: z.array(objectId).max(10).default([]),
    budgetMinMonthlyNaira: z.number().int().min(0).max(100_000_000),
    budgetMaxMonthlyNaira: z.number().int().min(0).max(100_000_000),
    preferredCategories: z.array(z.enum(LISTING_CATEGORIES)).max(11).default([]),
    arrangement: z.enum(["own_room", "shared_room", "any"]),
    moveInDate: isoDate,
    lookingForRoommate: z.boolean().default(true),
    lifestyle: z.object({
      cleanliness: z.number().int().min(1).max(5),
      smoking: z.enum(["never", "outside_only", "yes"]),
      pets: z.enum(["no_pets", "okay_with_pets", "have_pets"]),
      sleep: z.enum(["early", "flexible", "late"]),
      guests: z.enum(["rarely", "sometimes", "often"]),
      noise: z.enum(["quiet", "moderate", "lively"]),
      cooking: z.enum(["rarely", "sometimes", "daily"]),
    }),
    sharedFacilities: z.array(z.string().trim().min(2).max(40)).max(12).default([]),
    bio: shortText(600).optional(),
  })
  .refine((v) => v.budgetMaxMonthlyNaira >= v.budgetMinMonthlyNaira, { path: ["budgetMaxMonthlyNaira"], message: "Maximum must be at least the minimum" });

export async function upsertRoommateProfile(actor: Actor, input: z.infer<typeof roommateProfileInput>) {
  requireSeeker(actor);
  await connectDb();
  if (input.institutionId && !(await Institution.exists({ _id: input.institutionId }))) throw errors.validation("Unknown institution");
  const doc = {
    ...input,
    institutionId: input.institutionId ?? null,
    campus: input.campus ?? null,
    bio: input.bio ?? null,
    budgetMinMonthlyKobo: input.budgetMinMonthlyNaira * 100,
    budgetMaxMonthlyKobo: input.budgetMaxMonthlyNaira * 100,
    moveInDate: parseISODate(input.moveInDate),
  };
  await RoommateProfile.updateOne({ userId: actor.userId }, { $set: doc, $setOnInsert: { userId: actor.userId } }, { upsert: true, runValidators: true });
  await audit(actor, "roommate_profile.updated", "RoommateProfile", null, { discoverable: input.discoverable });
}

export async function getMyRoommateProfile(actor: Actor) {
  await connectDb();
  return RoommateProfile.findOne({ userId: actor.userId }).lean();
}

function toMatchProfile(p: Profile): MatchProfile {
  return {
    budgetMinMonthlyKobo: p.budgetMinMonthlyKobo,
    budgetMaxMonthlyKobo: p.budgetMaxMonthlyKobo,
    preferredAreas: p.preferredAreas,
    commuteZoneIds: p.commuteZoneIds.map(String),
    institutionId: p.institutionId?.toString() ?? null,
    moveInDate: p.moveInDate,
    arrangement: p.arrangement,
    lifestyle: p.lifestyle,
  };
}

/** What another member may see: respects the owner's visibility choices, never contact details. */
function publicView(p: Profile, institutionName: string | null) {
  return {
    id: p._id.toString(),
    userId: p.userId.toString(),
    displayName: p.displayName,
    occupation: p.visibleFields.occupation ? p.occupation : null,
    institution: p.visibleFields.institution ? institutionName : null,
    campus: p.visibleFields.institution ? p.campus : null,
    budget: p.visibleFields.budget ? { minKobo: p.budgetMinMonthlyKobo, maxKobo: p.budgetMaxMonthlyKobo } : null,
    bio: p.visibleFields.bio ? p.bio : null,
    preferredAreas: p.preferredAreas,
    arrangement: p.arrangement,
    moveInDate: p.moveInDate,
    lifestyle: p.lifestyle,
    preferredCategories: p.preferredCategories,
  };
}

export const discoverQuery = z.object({
  occupation: z.enum(["student", "professional", "other"]).optional(),
  institution: objectId.optional(),
  area: z.string().trim().max(60).optional(),
  min_score: z.coerce.number().int().min(0).max(100).default(0),
  page: z.coerce.number().int().min(1).default(1),
});

/** Members-only discovery, ranked by compatibility with the viewer's own profile. */
export async function discoverRoommates(actor: Actor, q: z.infer<typeof discoverQuery>) {
  requireSeeker(actor);
  await connectDb();
  const mine = (await RoommateProfile.findOne({ userId: actor.userId }).lean()) as Profile | null;
  if (!mine) return { needsProfile: true as const, items: [], total: 0 };
  const blocked = await blockedIds(actor.userId);
  const filter: Record<string, unknown> = {
    discoverable: true,
    lookingForRoommate: true,
    userId: { $nin: [new ObjectId(actor.userId), ...[...blocked].map((b) => new ObjectId(b))] },
    moveInDate: { $gte: new Date(Date.now() - 60 * 86400_000) },
  };
  if (q.occupation) filter.occupation = q.occupation;
  if (q.institution) filter.institutionId = q.institution;
  if (q.area) filter.preferredAreas = { $regex: q.area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const candidates = (await RoommateProfile.find(filter).limit(500).lean()) as Profile[];
  // Hide deactivated users.
  const active = new Set((await User.find({ _id: { $in: candidates.map((c) => c.userId) }, status: "active" }).select("_id").lean()).map((u) => u._id.toString()));
  const insts = new Map((await Institution.find({ _id: { $in: candidates.map((c) => c.institutionId).filter((x): x is mongoose.Types.ObjectId => Boolean(x)) } }).select("shortName").lean()).map((i) => [i._id.toString(), i.shortName]));
  const conns = await RoommateConnection.find({ $or: [{ fromUserId: actor.userId }, { toUserId: actor.userId }] }).lean();
  const me = toMatchProfile(mine);
  const scored = candidates
    .filter((c) => active.has(c.userId.toString()))
    .map((c) => {
      const m = matchRoommates(me, toMatchProfile(c));
      const other = c.userId.toString();
      const liked = conns.some((x) => x.kind === "like" && x.fromUserId.toString() === actor.userId && x.toUserId.toString() === other);
      const request = conns.find((x) => x.kind === "request" && ((x.fromUserId.toString() === actor.userId && x.toUserId.toString() === other) || (x.toUserId.toString() === actor.userId && x.fromUserId.toString() === other)));
      return { profile: publicView(c, c.institutionId ? (insts.get(c.institutionId.toString()) ?? null) : null), match: m, liked, request: request ? { status: request.status, outgoing: request.fromUserId.toString() === actor.userId } : null };
    })
    .filter((x) => x.match.score >= q.min_score)
    .sort((a, b) => b.match.score - a.match.score);
  const pageSize = 24;
  return { needsProfile: false as const, items: scored.slice((q.page - 1) * pageSize, q.page * pageSize), total: scored.length };
}

export async function viewRoommateProfile(actor: Actor, profileId: string) {
  requireSeeker(actor);
  await connectDb();
  const p = (await RoommateProfile.findOne({ _id: assertId(profileId) }).lean()) as Profile | null;
  if (!p || (!p.discoverable && p.userId.toString() !== actor.userId)) throw errors.notFound("Profile not found");
  if (await isBlockedBetween(actor.userId, p.userId.toString())) throw errors.notFound("Profile not found");
  const mine = (await RoommateProfile.findOne({ userId: actor.userId }).lean()) as Profile | null;
  const inst = p.institutionId ? await Institution.findById(p.institutionId).select("shortName").lean() : null;
  return { profile: publicView(p, inst?.shortName ?? null), match: mine && mine.userId.toString() !== p.userId.toString() ? matchRoommates(toMatchProfile(mine), toMatchProfile(p)) : null };
}

/* ============================== Connections ============================== */

export async function likeProfile(actor: Actor, toUserId: string, like: boolean) {
  requireSeeker(actor);
  await connectDb();
  if (toUserId === actor.userId) throw errors.validation("That's you");
  if (like) {
    await RoommateConnection.updateOne(
      { fromUserId: actor.userId, toUserId, kind: "like" },
      { $set: { status: "pending" }, $setOnInsert: { fromUserId: actor.userId, toUserId, kind: "like" } },
      { upsert: true },
    );
  } else await RoommateConnection.deleteOne({ fromUserId: actor.userId, toUserId, kind: "like" });
  return { liked: like };
}

export const connectInput = z.object({ toUserId: objectId, message: shortText(500).optional() });

/** Send a connection request. The other person must have a discoverable profile; one pending request per pair. */
export async function sendConnectionRequest(actor: Actor, input: z.infer<typeof connectInput>) {
  requireSeeker(actor);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before connecting");
  await connectDb();
  if (input.toUserId === actor.userId) throw errors.validation("That's you");
  const [mine, theirs] = await Promise.all([RoommateProfile.exists({ userId: actor.userId }), RoommateProfile.findOne({ userId: input.toUserId, discoverable: true }).select("_id").lean()]);
  if (!mine) throw errors.validation("Create your roommate profile first");
  if (!theirs) throw errors.notFound("Profile not found");
  if (await isBlockedBetween(actor.userId, input.toUserId)) throw errors.notFound("Profile not found");
  await rateLimit({ bucket: "roommate-requests", limit: 25, windowSeconds: 86400 }, actor.userId);
  // If they already asked us, accept instead of creating a second request.
  const reverse = await RoommateConnection.findOne({ fromUserId: input.toUserId, toUserId: actor.userId, kind: "request", status: "pending" }).lean();
  if (reverse) return respondToRequest(actor, reverse._id.toString(), true);
  try {
    await RoommateConnection.updateOne(
      { fromUserId: actor.userId, toUserId: input.toUserId, kind: "request", status: { $in: ["declined", "cancelled"] } },
      { $set: { status: "pending", message: input.message ?? null, respondedAt: null } },
    ).then(async (r) => {
      if (r.matchedCount === 0) {
        await RoommateConnection.create({ fromUserId: actor.userId, toUserId: input.toUserId, kind: "request", message: input.message ?? null });
      }
    });
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("You've already sent a request to this person");
    throw e;
  }
  await notify({
    userId: input.toUserId,
    type: "roommate_request",
    title: "New roommate request",
    body: `${actor.name.split(" ")[0]} would like to connect about sharing a home.`,
    link: "/tenant/roommates",
    dedupeKey: `roommate_req:${actor.userId}:${input.toUserId}:${Math.floor(Date.now() / 86400_000)}`,
  });
  return { status: "pending" };
}

export async function respondToRequest(actor: Actor, requestId: string, accept: boolean) {
  requireSeeker(actor);
  await connectDb();
  const r = await RoommateConnection.findOneAndUpdate(
    { _id: assertId(requestId), toUserId: actor.userId, kind: "request", status: "pending" },
    { $set: { status: accept ? "accepted" : "declined", respondedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!r) throw errors.notFound("Request not found");
  let conversationId: string | null = null;
  if (accept) {
    conversationId = await ensurePairConversation("roommate", r.fromUserId.toString(), actor.userId);
    await notify({
      userId: r.fromUserId.toString(),
      type: "roommate_match",
      title: "It's a match",
      body: `${actor.name.split(" ")[0]} accepted your roommate request. You can chat now.`,
      link: `/tenant/messages/${conversationId}`,
      dedupeKey: `roommate_match:${r._id}`,
    });
  }
  return { status: accept ? "accepted" : "declined", conversationId };
}

export async function cancelRequest(actor: Actor, requestId: string) {
  await connectDb();
  const r = await RoommateConnection.updateOne({ _id: assertId(requestId), fromUserId: actor.userId, kind: "request", status: "pending" }, { $set: { status: "cancelled" } });
  if (!r.modifiedCount) throw errors.notFound();
}

export async function myConnections(actor: Actor) {
  requireSeeker(actor);
  await connectDb();
  const rows = await RoommateConnection.find({ kind: "request", $or: [{ fromUserId: actor.userId }, { toUserId: actor.userId }], status: { $in: ["pending", "accepted"] } })
    .sort({ updatedAt: -1 })
    .lean();
  const others = rows.map((r) => (r.fromUserId.toString() === actor.userId ? r.toUserId : r.fromUserId));
  const profiles = new Map(((await RoommateProfile.find({ userId: { $in: others } }).lean()) as Profile[]).map((p) => [p.userId.toString(), p]));
  const mine = (await RoommateProfile.findOne({ userId: actor.userId }).lean()) as Profile | null;
  const convs = new Map(
    (await Conversation.find({ kind: "roommate", pairKey: { $in: others.map((o) => [o.toString(), actor.userId].sort().join(":")) } }).select("pairKey").lean()).map((c) => [c.pairKey!, c._id.toString()]),
  );
  return rows.map((r, i) => {
    const other = others[i]!.toString();
    const p = profiles.get(other);
    return {
      id: r._id.toString(),
      status: r.status,
      incoming: r.toUserId.toString() === actor.userId,
      message: r.message,
      otherUserId: other,
      profile: p ? publicView(p, null) : null,
      score: p && mine ? matchRoommates(toMatchProfile(mine), toMatchProfile(p)).score : null,
      conversationId: convs.get([other, actor.userId].sort().join(":")) ?? null,
    };
  });
}

/* ============================== Housing groups ============================== */

export const groupInput = z.object({ name: requiredText(60) });

/** Only people you've mutually connected with can be invited (verified email required). */
async function isConnected(a: string, b: string) {
  return Boolean(await RoommateConnection.exists({ kind: "request", status: "accepted", $or: [{ fromUserId: a, toUserId: b }, { fromUserId: b, toUserId: a }] }));
}

export async function createGroup(actor: Actor, input: z.infer<typeof groupInput>) {
  requireSeeker(actor);
  await connectDb();
  const g = await HousingGroup.create({ name: input.name, ownerId: actor.userId, memberIds: [actor.userId] });
  await Conversation.create({ kind: "group", groupId: g._id, title: input.name, participantIds: [new ObjectId(actor.userId)], readState: [] });
  return g.toObject();
}

export async function inviteToGroup(actor: Actor, groupId: string, userId: string) {
  requireSeeker(actor);
  await connectDb();
  const g = await HousingGroup.findOne({ _id: assertId(groupId), memberIds: new ObjectId(actor.userId), status: "active" }).lean();
  if (!g) throw errors.notFound("Group not found");
  if (!(await isConnected(actor.userId, userId))) throw errors.forbidden("You can only invite people you've connected with");
  const u = await User.findOne({ _id: userId, status: "active", emailVerifiedAt: { $ne: null } }).select("_id").lean();
  if (!u) throw errors.validation("This person needs a verified account to join a group");
  if (g.memberIds.length >= 8) throw errors.conflict("Groups are limited to 8 people");
  await HousingGroup.updateOne({ _id: g._id }, { $addToSet: { invitedIds: new ObjectId(userId) } });
  await notify({ userId, type: "roommate_request", title: `Invitation to join "${g.name}"`, body: `${actor.name.split(" ")[0]} invited you to search for a home together.`, link: "/tenant/roommates", dedupeKey: `group_invite:${g._id}:${userId}` });
}

export async function respondToGroupInvite(actor: Actor, groupId: string, accept: boolean) {
  requireSeeker(actor);
  await connectDb();
  const g = await HousingGroup.findOne({ _id: assertId(groupId), invitedIds: new ObjectId(actor.userId), status: "active" }).lean();
  if (!g) throw errors.notFound("Invitation not found");
  await HousingGroup.updateOne({ _id: g._id }, { $pull: { invitedIds: new ObjectId(actor.userId) }, ...(accept ? { $addToSet: { memberIds: new ObjectId(actor.userId) } } : {}) });
  if (accept) await Conversation.updateOne({ kind: "group", groupId: g._id }, { $addToSet: { participantIds: new ObjectId(actor.userId) } });
}

export async function leaveGroup(actor: Actor, groupId: string) {
  await connectDb();
  const g = await HousingGroup.findOne({ _id: assertId(groupId), memberIds: new ObjectId(actor.userId) }).lean();
  if (!g) throw errors.notFound();
  const remaining = g.memberIds.filter((m) => m.toString() !== actor.userId);
  await HousingGroup.updateOne({ _id: g._id }, { $set: { memberIds: remaining, ...(remaining.length === 0 ? { status: "closed" } : {}), ...(g.ownerId.toString() === actor.userId && remaining[0] ? {} : {}) } });
  await Conversation.updateOne({ kind: "group", groupId: g._id }, { $pull: { participantIds: new ObjectId(actor.userId) } });
}

export async function shareListingWithGroup(actor: Actor, groupId: string, listingId: string) {
  await connectDb();
  const r = await HousingGroup.updateOne({ _id: assertId(groupId), memberIds: new ObjectId(actor.userId), status: "active" }, { $addToSet: { savedListingIds: new ObjectId(assertId(listingId)) } });
  if (!r.matchedCount) throw errors.notFound();
}

export async function myGroups(actor: Actor) {
  await connectDb();
  const groups = await HousingGroup.find({ $or: [{ memberIds: new ObjectId(actor.userId) }, { invitedIds: new ObjectId(actor.userId) }], status: "active" })
    .populate<{ memberIds: { _id: mongoose.Types.ObjectId; name: string }[] }>("memberIds", "name")
    .populate<{ savedListingIds: { _id: mongoose.Types.ObjectId; title: string; annualRentKobo: number; address: { neighbourhood: string } }[] }>("savedListingIds", "title annualRentKobo address")
    .lean();
  const convs = new Map((await Conversation.find({ kind: "group", groupId: { $in: groups.map((g) => g._id) } }).select("groupId").lean()).map((c) => [c.groupId!.toString(), c._id.toString()]));
  return groups.map((g) => ({ ...g, invited: g.invitedIds.some((i) => i.toString() === actor.userId), conversationId: convs.get(g._id.toString()) ?? null }));
}

/* ============================== Room sharing ============================== */

export const roomShareInput = z.object({
  title: requiredText(120),
  description: requiredText(3000).pipe(z.string().min(30, "Describe the room and the home")),
  roomType: z.enum(["private_room", "shared_room", "ensuite_room"]),
  contributionNaira: z.number().int().min(1).max(100_000_000),
  contributionPeriod: z.enum(["monthly", "annual"]),
  address: z.object({ state: z.enum(NIGERIAN_STATES).refine(isLaunchState, NOT_IN_LAUNCH_AREA), city: requiredText(80), lga: requiredText(80), neighbourhood: requiredText(80) }),
  commuteZoneId: objectId.nullable().optional(),
  institutionId: objectId.nullable().optional(),
  sharedFacilities: z.array(z.string().trim().min(2).max(40)).max(15).default([]),
  houseRules: z.array(z.string().trim().min(2).max(120)).max(15).default([]),
  availableFrom: isoDate,
  preferences: shortText(600).optional(),
  authorisation: z.enum(["landlord_authorised", "lease_permits"], { error: "Confirm your landlord allows room sharing" }),
});

export async function createRoomShare(actor: Actor, input: z.infer<typeof roomShareInput>) {
  requireSeeker(actor);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before listing a room");
  await connectDb();
  await rateLimit({ bucket: "room-share-create", limit: 5, windowSeconds: 86400 }, actor.userId);
  const r = await RoomShareListing.create({
    ...input,
    ownerId: actor.userId,
    contributionKobo: input.contributionNaira * 100,
    commuteZoneId: input.commuteZoneId ?? null,
    institutionId: input.institutionId ?? null,
    availableFrom: parseISODate(input.availableFrom),
    preferences: input.preferences ?? null,
    authorisedAt: new Date(),
    status: "paused", // published once photos are added
  });
  await audit(actor, "room_share.created", "RoomShareListing", r._id.toString(), { authorisation: input.authorisation });
  return r.toObject();
}

export async function updateRoomShare(actor: Actor, id: string, input: z.infer<typeof roomShareInput>) {
  await connectDb();
  const r = await RoomShareListing.updateOne(
    { _id: assertId(id), ownerId: actor.userId, status: { $ne: "removed" } },
    { $set: { ...input, contributionKobo: input.contributionNaira * 100, availableFrom: parseISODate(input.availableFrom), commuteZoneId: input.commuteZoneId ?? null, institutionId: input.institutionId ?? null, preferences: input.preferences ?? null } },
  );
  if (!r.matchedCount) throw errors.notFound();
}

export async function setRoomShareStatus(actor: Actor, id: string, status: "published" | "paused" | "filled" | "removed") {
  await connectDb();
  const r = await RoomShareListing.findOne({ _id: assertId(id), ownerId: actor.userId, status: { $ne: "removed" } }).lean();
  if (!r) throw errors.notFound();
  if (status === "published" && r.imageAssetIds.length < 2) throw errors.validation("Add at least 2 real photos before publishing");
  await RoomShareListing.updateOne({ _id: r._id }, { $set: { status } });
}

export const roomSearchQuery = z.object({
  city: z.string().trim().max(80).optional(),
  state: z.enum(NIGERIAN_STATES).optional(),
  institution: objectId.optional(),
  max_monthly: z.coerce.number().int().min(0).optional(),
  room_type: z.enum(["private_room", "shared_room", "ensuite_room"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export async function searchRoomShares(q: z.infer<typeof roomSearchQuery>) {
  await connectDb();
  const filter: Record<string, unknown> = { status: "published", "address.state": { $in: LAUNCH_STATES } };
  if (q.city) filter["address.city"] = { $regex: `^${q.city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" };
  if (q.state) filter["address.state"] = q.state;
  if (q.institution) filter.institutionId = q.institution;
  if (q.room_type) filter.roomType = q.room_type;
  if (q.max_monthly != null) {
    filter.$or = [
      { contributionPeriod: "monthly", contributionKobo: { $lte: q.max_monthly * 100 } },
      { contributionPeriod: "annual", contributionKobo: { $lte: q.max_monthly * 1200 } },
    ];
  }
  const [rows, total] = await Promise.all([
    RoomShareListing.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * 24).limit(24).lean(),
    RoomShareListing.countDocuments(filter),
  ]);
  const urls = await imageUrls(rows.map((r) => r.imageAssetIds[0]).filter(Boolean) as mongoose.Types.ObjectId[]);
  return { items: rows.map((r) => ({ ...r, imageUrl: r.imageAssetIds[0] ? (urls.get(r.imageAssetIds[0].toString()) ?? null) : null })), total };
}

export async function getRoomShare(actor: Actor | null, id: string) {
  await connectDb();
  const r = await RoomShareListing.findOne({ _id: assertId(id) }).lean();
  const isOwner = actor?.userId === r?.ownerId.toString();
  if (!r || (r.status !== "published" && !isOwner)) throw errors.notFound("Room not found");
  if (actor && !isOwner && (await isBlockedBetween(actor.userId, r.ownerId.toString()))) throw errors.notFound("Room not found");
  const [owner, urls, institution, myApp] = await Promise.all([
    User.findById(r.ownerId).select("name createdAt emailVerifiedAt identityVerifiedAt").lean(),
    imageUrls(r.imageAssetIds, 1600),
    r.institutionId ? Institution.findById(r.institutionId).select("name").lean() : null,
    actor ? RoomShareApplication.findOne({ roomShareId: r._id, applicantId: actor.userId }).sort({ createdAt: -1 }).lean() : null,
  ]);
  return {
    room: { ...r, images: r.imageAssetIds.map((a) => ({ id: a.toString(), url: urls.get(a.toString()) ?? `/api/assets/${a}` })) },
    owner: owner ? { displayName: owner.name.split(" ")[0], memberSince: owner.createdAt, identityVerified: Boolean(owner.identityVerifiedAt) } : null,
    institution: institution?.name ?? null,
    isOwner,
    myApplication: myApp ? { status: myApp.status } : null,
  };
}

export const roomApplyInput = z.object({ message: z.string().trim().min(20, "Introduce yourself in a few sentences").max(1000) });

export async function applyForRoom(actor: Actor, roomShareId: string, input: z.infer<typeof roomApplyInput>) {
  requireSeeker(actor);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before applying");
  await connectDb();
  const r = await RoomShareListing.findOne({ _id: assertId(roomShareId), status: "published" }).lean();
  if (!r) throw errors.notFound("Room not found");
  if (r.ownerId.toString() === actor.userId) throw errors.validation("This is your own listing");
  if (await isBlockedBetween(actor.userId, r.ownerId.toString())) throw errors.notFound("Room not found");
  try {
    const a = await RoomShareApplication.create({ roomShareId: r._id, ownerId: r.ownerId, applicantId: actor.userId, message: input.message });
    await RoomShareListing.updateOne({ _id: r._id }, { $inc: { "stats.applications": 1 } });
    await notify({ userId: r.ownerId.toString(), type: "room_share_update", title: `New request for your room: ${r.title}`, body: `${actor.name.split(" ")[0]} would like the room.`, link: "/tenant/rooms", dedupeKey: `room_app:${a._id}` });
    return a.toObject();
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("You've already asked about this room");
    throw e;
  }
}

/** Owner accepts → a private chat opens between owner and applicant. */
export async function decideRoomApplication(actor: Actor, id: string, action: "accept" | "decline" | "withdraw") {
  await connectDb();
  const a = await RoomShareApplication.findOne({ _id: assertId(id), active: true, $or: [{ ownerId: actor.userId }, { applicantId: actor.userId }] }).lean();
  if (!a) throw errors.notFound();
  const isOwner = a.ownerId.toString() === actor.userId;
  if (action === "withdraw" ? isOwner : !isOwner) throw errors.forbidden();
  const status = action === "accept" ? "accepted" : action === "decline" ? "declined" : "withdrawn";
  await RoomShareApplication.updateOne({ _id: a._id }, { $set: { status, active: false } });
  let conversationId: string | null = null;
  if (action === "accept") {
    conversationId = await ensurePairConversation("room_share", a.ownerId.toString(), a.applicantId.toString(), { roomShareId: a.roomShareId.toString(), initiatorId: a.applicantId.toString() });
  }
  await notify({
    userId: isOwner ? a.applicantId.toString() : a.ownerId.toString(),
    type: "room_share_update",
    title: `Room request ${status}`,
    body: action === "accept" ? "You can now chat about the room. Never pay before you've seen the room and met in person." : "See Share a Room for details.",
    link: conversationId ? `/tenant/messages/${conversationId}` : "/tenant/rooms",
    dedupeKey: `room_app:${a._id}:${status}`,
  });
  return { status, conversationId };
}

export async function myRoomShares(actor: Actor) {
  await connectDb();
  const [mine, incoming, outgoing] = await Promise.all([
    RoomShareListing.find({ ownerId: actor.userId, status: { $ne: "removed" } }).sort({ updatedAt: -1 }).lean(),
    RoomShareApplication.find({ ownerId: actor.userId }).sort({ createdAt: -1 }).limit(100).populate<{ applicantId: { name: string } }>("applicantId", "name").populate<{ roomShareId: { title: string } }>("roomShareId", "title").lean(),
    RoomShareApplication.find({ applicantId: actor.userId }).sort({ createdAt: -1 }).limit(100).populate<{ roomShareId: { _id: mongoose.Types.ObjectId; title: string } }>("roomShareId", "title").lean(),
  ]);
  return { mine, incoming, outgoing };
}
