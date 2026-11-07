import { describe, expect, it } from "vitest";
import { AuditLog, Conversation, PropertyCommuteCache, Listing, RoomShareListing } from "@/server/models";
import {
  adminUpsertFare,
  getCommuteProfile,
  manualTrueCost,
  putCommuteProfile,
  recomputeCacheForListing,
  trueCostForListing,
} from "@/server/services/commute";
import { getPublicListing, listSaved, searchListings, searchQuery, toggleSave, updateListing } from "@/server/services/listings";
import {
  applyForRoom,
  createGroup,
  createRoomShare,
  decideRoomApplication,
  discoverRoommates,
  inviteToGroup,
  respondToRequest,
  roommateProfileInput,
  roomShareInput,
  sendConnectionRequest,
  setRoomShareStatus,
  upsertRoommateProfile,
} from "@/server/services/roommates";
import { uploadAsset } from "@/server/services/assets";
import { blockUser } from "@/server/services/trust";
import { iso, makeUser } from "../support/factories";
import { PNG, fare, listingData, makeAdmin, makeZones, publishedListing } from "../support/market";

const INCOME = 987_654; // distinctive so leaks are easy to spot

describe("true cost of living", () => {
  async function setup() {
    const z = await makeZones();
    await fare(z.yaba._id, z.vi._id, 700, 55);
    await fare(z.ajah._id, z.vi._id, 1200, 80, "mixed");
    // Ikorodu → VI deliberately has no fare row.
    const landlord = await makeUser("landlord");
    const yaba = await publishedListing(landlord, { rent: 2_400_000, title: "Yaba flat", commuteZoneId: z.yaba._id.toString() }, 1);
    const ajah = await publishedListing(landlord, { rent: 1_800_000, title: "Ajah flat", commuteZoneId: z.ajah._id.toString() }, 2);
    const ikorodu = await publishedListing(landlord, { rent: 900_000, title: "Ikorodu flat", commuteZoneId: z.ikorodu._id.toString() }, 3);
    return { z, landlord, yaba, ajah, ikorodu };
  }

  it("builds the commute cache on publish and sorts by true monthly cost, excluding unknown routes", async () => {
    const { z } = await setup();
    expect(await PropertyCommuteCache.countDocuments()).toBe(2);
    const res = await searchListings(searchQuery.parse({ workplace_zone_id: z.vi._id.toString(), sort: "true_cost" }), null);
    expect(res.items.map((i) => i.title)).toEqual(["Ajah flat", "Yaba flat"]); // Ikorodu excluded: no fare data
    const ajah = res.items[0]!.commute!;
    expect(ajah.typicalNaira).toBe(1200 * 44);
    expect(ajah.trueCostTypicalNaira).toBe(150_000 + 10_000 + 20_000 + 5_000 + 1200 * 44); // listing utilities beat zone defaults
    // Without a true-cost filter/sort the Ikorodu listing still shows (just without a commute line).
    expect((await searchListings(searchQuery.parse({ workplace_zone_id: z.vi._id.toString() }), null)).total).toBe(3);
  });

  it("combines a keyword search with the true-cost sort", async () => {
    const { z } = await setup();
    const res = await searchListings(searchQuery.parse({ q: "flat", workplace_zone_id: z.vi._id.toString(), sort: "true_cost" }), null);
    expect(res.items.map((i) => i.title)).toEqual(["Ajah flat", "Yaba flat"]);
    // Before the text index exists (fresh database), keyword search degrades instead of failing.
    const textIndex = (await Listing.collection.indexes()).find((i) => "textIndexVersion" in i)!;
    await Listing.collection.dropIndex(textIndex.name!);
    try {
      const fallback = await searchListings(searchQuery.parse({ q: "Ajah", workplace_zone_id: z.vi._id.toString(), sort: "true_cost" }), null);
      expect(fallback.items.map((i) => i.title)).toEqual(["Ajah flat"]);
    } finally {
      await Listing.createIndexes();
    }
  });

  it("filters by commute minutes and by % of private income", async () => {
    const { z } = await setup();
    const seeker = await makeUser("tenant");
    expect((await searchListings(searchQuery.parse({ workplace_zone_id: z.vi._id.toString(), max_commute_minutes: "60" }), null)).items.map((i) => i.title)).toEqual(["Yaba flat"]);
    await putCommuteProfile(seeker, { workplaceZoneId: z.vi._id.toString(), primaryMode: "mixed", monthlyIncomeNaira: 600_000, maxCommuteBudgetPct: 40 });
    const res = await searchListings(searchQuery.parse({ workplace_zone_id: z.vi._id.toString(), max_true_cost_pct: "40" }), seeker);
    expect(res.incomeApplied).toBe(true);
    expect(res.items.map((i) => i.title)).toEqual(["Ajah flat"]); // Yaba ≈ 270k > 240k
    expect(res.items[0]!.commute?.affordability).toBe("Manageable");
  });

  it("income never leaves the owner's profile endpoint", async () => {
    const { z, yaba } = await setup();
    const seeker = await makeUser("tenant");
    await putCommuteProfile(seeker, { workplaceZoneId: z.vi._id.toString(), primaryMode: "mixed", monthlyIncomeNaira: INCOME, maxCommuteBudgetPct: 40 });
    expect((await getCommuteProfile(seeker))?.monthlyIncomeNaira).toBe(INCOME);
    const leaks = [
      await searchListings(searchQuery.parse({ workplace_zone_id: z.vi._id.toString(), max_true_cost_pct: "50" }), seeker),
      await getPublicListing(yaba, seeker),
      await trueCostForListing(seeker, yaba, {}),
      await listSaved(seeker, { workplaceZoneId: z.vi._id.toString() }),
      await manualTrueCost(seeker, { annualRentNaira: 1_000_000, utilitiesMonthlyNaira: 0, originZoneId: z.yaba._id.toString(), workplaceZoneId: z.vi._id.toString() }),
    ];
    for (const r of leaks) expect(JSON.stringify(r)).not.toContain(String(INCOME));
    const tc = await trueCostForListing(seeker, yaba, {});
    expect(tc.affordability?.label).toBeDefined();
    const audits = await AuditLog.find({ action: "commute_profile.updated" }).lean();
    expect(JSON.stringify(audits)).not.toContain(String(INCOME));
  });

  it("missing fare: no guess, a suggested nearby zone instead", async () => {
    const { z, ikorodu } = await setup();
    const r = await trueCostForListing(null, ikorodu, { workplace_zone_id: z.vi._id.toString() });
    expect(r.total).toBeNull();
    expect(r.unavailableReason).toBe("no_fare");
    expect(r.suggestion?.name).toBeDefined();
  });

  it("recomputes cache rows when a fare changes and when a listing changes zone", async () => {
    const { z, landlord, yaba, ikorodu } = await setup();
    const admin = await makeAdmin(["commute_data"]);
    const row = (await (await import("@/server/models")).CommuteFare.findOne({ originZoneId: z.yaba._id }).lean())!;
    const input = { originZoneId: z.yaba._id.toString(), destinationZoneId: z.vi._id.toString(), mode: "mixed" as const, fareMinNaira: 800, fareTypicalNaira: 1000, fareMaxNaira: 1500, durationMinMinutes: 40, durationTypicalMinutes: 50, durationMaxMinutes: 90, peakMultiplier: 1.2, dataSource: "field_survey" as const, lastVerifiedAt: new Date().toISOString() };
    await expect(adminUpsertFare(await makeAdmin(["moderation"]), row._id.toString(), input)).rejects.toThrow(/permission/);
    await adminUpsertFare(admin, row._id.toString(), input);
    const c = await PropertyCommuteCache.findOne({ propertyId: yaba }).lean();
    expect(c?.estimatedMonthlyCommuteTypicalNaira).toBe(1000 * 44);
    const audit = await AuditLog.findOne({ action: "commute.fare_updated" }).lean();
    expect(audit?.metadata).toMatchObject({ before: { fare: [560, 700, 1050] }, after: { fare: [800, 1000, 1500] } });
    // Listing moves zone → its cache rows follow.
    const prev = (await (await import("@/server/models")).Listing.findById(ikorodu).lean())!;
    await updateListing(landlord, ikorodu, listingData({ rent: 900_000, title: "Ikorodu flat", commuteZoneId: z.yaba._id.toString(), address: { ...prev.address, line1: prev.address.line1 ?? undefined } }));
    expect(await PropertyCommuteCache.countDocuments({ propertyId: ikorodu })).toBe(1);
    expect(await recomputeCacheForListing(ikorodu)).toBe(1); // idempotent
    expect(await PropertyCommuteCache.countDocuments({ propertyId: ikorodu })).toBe(1);
  });

  it("dashboard ranks saved homes by true monthly cost", async () => {
    const { z, yaba, ajah, ikorodu } = await setup();
    const seeker = await makeUser("tenant");
    for (const id of [yaba, ikorodu, ajah]) await toggleSave(seeker, id, true);
    const ranked = await listSaved(seeker, { workplaceZoneId: z.vi._id.toString() });
    expect(ranked.map((r) => r.title)).toEqual(["Ajah flat", "Yaba flat", "Ikorodu flat"]);
    void Listing;
  });
});

const profile = (over: Record<string, unknown> = {}) =>
  roommateProfileInput.parse({
    displayName: "Tolu",
    discoverable: true,
    visibleFields: { institution: true, occupation: true, budget: true, bio: true },
    occupation: "professional",
    preferredAreas: ["Yaba"],
    budgetMinMonthlyNaira: 80_000,
    budgetMaxMonthlyNaira: 150_000,
    arrangement: "own_room",
    moveInDate: iso(30),
    lifestyle: { cleanliness: 4, smoking: "never", pets: "no_pets", sleep: "early", guests: "rarely", noise: "quiet", cooking: "daily" },
    ...over,
  });

describe("roommates", () => {
  it("discovery ranks by compatibility, hides blocked and hidden profiles, and respects field visibility", async () => {
    const me = await makeUser("tenant");
    const good = await makeUser("tenant");
    const poor = await makeUser("tenant");
    const hidden = await makeUser("tenant");
    await upsertRoommateProfile(me, profile());
    await upsertRoommateProfile(good, profile({ displayName: "Ada", visibleFields: { institution: true, occupation: true, budget: false, bio: true } }));
    await upsertRoommateProfile(poor, profile({ displayName: "Bayo", budgetMinMonthlyNaira: 400_000, budgetMaxMonthlyNaira: 500_000, preferredAreas: ["Lekki"], lifestyle: { cleanliness: 1, smoking: "yes", pets: "have_pets", sleep: "late", guests: "often", noise: "lively", cooking: "rarely" } }));
    await upsertRoommateProfile(hidden, profile({ displayName: "Hidden", discoverable: false }));
    const res = await discoverRoommates(me, { min_score: 0, page: 1 });
    expect(res.items.map((i) => i.profile.displayName)).toEqual(["Ada", "Bayo"]);
    expect(res.items[0]!.match.score).toBeGreaterThan(res.items[1]!.match.score);
    expect(res.items[0]!.profile.budget).toBeNull();
    expect(JSON.stringify(res)).not.toContain(good.email);
    await blockUser(me, poor.userId, true);
    expect((await discoverRoommates(me, { min_score: 0, page: 1 })).items.map((i) => i.profile.displayName)).toEqual(["Ada"]);
  });

  it("chat opens only after mutual acceptance; groups only invite connections", async () => {
    const a = await makeUser("tenant");
    const b = await makeUser("tenant");
    const stranger = await makeUser("tenant");
    await upsertRoommateProfile(a, profile());
    await upsertRoommateProfile(b, profile({ displayName: "Bisi" }));
    await sendConnectionRequest(a, { toUserId: b.userId });
    expect(await Conversation.countDocuments({ kind: "roommate" })).toBe(0);
    const { RoommateConnection } = await import("@/server/models");
    const req = await RoommateConnection.findOne({ fromUserId: a.userId, kind: "request" }).lean();
    await expect(respondToRequest(a, req!._id.toString(), true)).rejects.toThrow(/not found/i); // only the recipient can accept
    const r = await respondToRequest(b, req!._id.toString(), true);
    expect(r.conversationId).toBeTruthy();
    expect(await Conversation.countDocuments({ kind: "roommate" })).toBe(1);
    const g = await createGroup(a, { name: "Yaba house hunt" });
    await inviteToGroup(a, g._id.toString(), b.userId);
    await expect(inviteToGroup(a, g._id.toString(), stranger.userId)).rejects.toThrow(/connected with/);
  });
});

describe("room sharing", () => {
  const input = () =>
    roomShareInput.parse({
      title: "Room in 2-bed flat, Surulere",
      description: "Spacious second bedroom in a quiet flat, shared kitchen and living room.",
      roomType: "private_room",
      contributionNaira: 90_000,
      contributionPeriod: "monthly",
      address: { state: "Lagos", city: "Lagos", lga: "Surulere", neighbourhood: "Surulere" },
      availableFrom: iso(14),
      authorisation: "landlord_authorised",
    });

  it("requires landlord authorisation and photos; accepted applicants get a private chat", async () => {
    expect(() => roomShareInput.parse({ ...input(), authorisation: undefined })).toThrow();
    const owner = await makeUser("tenant");
    const applicant = await makeUser("tenant");
    const room = await createRoomShare(owner, input());
    await expect(setRoomShareStatus(owner, room._id.toString(), "published")).rejects.toThrow(/2 real photos/);
    for (let i = 0; i < 2; i++) await uploadAsset(owner, { kind: "room_share_image", roomShareId: room._id.toString(), fileName: `${i}.png`, body: PNG(90 + i) });
    await setRoomShareStatus(owner, room._id.toString(), "published");
    expect((await RoomShareListing.findById(room._id).lean())?.status).toBe("published");
    const app = await applyForRoom(applicant, room._id.toString(), { message: "Hi, I'm a quiet nurse working in Surulere, tidy and respectful." });
    await expect(applyForRoom(applicant, room._id.toString(), { message: "Hi again, still very interested in the room please." })).rejects.toThrow(/already asked/);
    const d = await decideRoomApplication(owner, app._id.toString(), "accept");
    expect(d.conversationId).toBeTruthy();
    expect((await Conversation.findById(d.conversationId).lean())?.participantIds).toHaveLength(2);
  });
});
