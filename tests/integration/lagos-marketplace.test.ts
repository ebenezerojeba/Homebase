import { describe, expect, it } from "vitest";
import { AuditLog, Listing, ListingImportBatch, Neighbourhood, Notification, User } from "@/server/models";
import { deleteAsset, uploadAsset } from "@/server/services/assets";
import { adminCreateListing, adminGetListing, adminListingStats, adminSetListingMedia, adminUpdateListing, recordListingCheck, revokeListingCheck } from "@/server/services/listing-admin";
import { commitImport, previewImport } from "@/server/services/listing-import";
import {
  confirmListing,
  createListing,
  getPublicListing,
  homepageSections,
  scanListingFreshness,
  searchListings,
  searchQuery,
  setListingMedia,
  similarListings,
  updateListing,
} from "@/server/services/listings";
import { addNeighbourhood, neighbourhoodsByLga, seedNeighbourhoods, updateNeighbourhood } from "@/server/services/locations";
import { applyForPartner, decidePartner } from "@/server/services/partners";
import { decideVerification, moderateListing, submitVerification } from "@/server/services/trust";
import { makeUser } from "../support/factories";
import { PNG, listingData, makeAdmin, publishedListing } from "../support/market";

const q = (o: Record<string, string> = {}) => searchQuery.parse(o);
const DAY = 86400_000;
const csv = (rows: Record<string, string>[]) => {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return Buffer.from([keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k] ?? "")).join(","))].join("\n"));
};
const row = (over: Record<string, string> = {}) => ({
  title: "3-bedroom flat in Surulere",
  property_type: "3-bedroom apartment",
  lga: "Surulere",
  neighbourhood: "Bode Thomas",
  address: "7 Adelabu Street",
  rent: "3500000",
  payment_frequency: "annual",
  service_charge: "200000",
  caution_fee: "350000",
  bedrooms: "3",
  bathrooms: "3",
  toilets: "4",
  amenities: "Prepaid meter, Borehole",
  description: "Three-bedroom flat with all rooms en-suite, prepaid meter and borehole, in a quiet close.",
  available_from: "now",
  landlord_email: "",
  ...over,
});

describe("data quality on landlord listings", () => {
  it("rejects non-Lagos LGAs and bedroom counts that contradict the category; records toilets and negotiable", async () => {
    expect(() => listingData({ address: { state: "Lagos", lga: "Yaba", neighbourhood: "Yaba", line1: "1 A Street" } })).toThrow(/20 LGAs/);
    expect(() => listingData({ bedrooms: 3 })).toThrow(/2 bedrooms/);
    const landlord = await makeUser("landlord");
    const base = listingData();
    const l = await createListing(landlord, { ...base, toilets: 3, pricing: { ...base.pricing, rentPeriod: "quarterly", rentNaira: 600_000, negotiable: true } });
    expect(l).toMatchObject({ toilets: 3, annualRentKobo: 240_000_000, pricing: { negotiable: true }, source: { channel: "landlord" } });
    expect(l.address.city).toBe("Lagos"); // given explicitly in the fixture
  });

  it("blocks the same landlord listing a property twice and flags copies by other accounts", async () => {
    const a = await makeUser("landlord");
    const b = await makeUser("landlord");
    const data = listingData({ address: { state: "Lagos", lga: "Ikeja", neighbourhood: "Opebi", line1: "No. 9 Allen Avenue" } });
    await createListing(a, data);
    await expect(createListing(a, { ...data, title: "Same flat again", address: { ...data.address, line1: "9, Allen Ave." } })).rejects.toThrow(/already listed/);
    const copy = await createListing(b, data);
    expect(copy.flags).toContain("possible_duplicate");
  });
});

describe("verification checks", () => {
  it("records contact, ownership and inspection separately; Verified needs all three; revocation is audited", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const mod = await makeAdmin(["moderation"]);
    const ver = await makeAdmin(["verification"]);
    await expect(recordListingCheck(mod, id, "ownership", { method: "documents" })).rejects.toThrow(/permission/);
    expect((await recordListingCheck(mod, id, "contact", { method: "phone", note: "Called landlord", confirmedPriceAndAvailability: true })).level).toBe("contact_verified");
    await expect(recordListingCheck(ver, id, "inspection", { method: "phone" })).rejects.toThrow(/in-person/);
    await recordListingCheck(ver, id, "ownership", { method: "documents", note: "C of O" });
    expect((await searchListings(q({ verified: "true" }), null)).total).toBe(0);
    expect((await recordListingCheck(ver, id, "inspection", { method: "site_visit", note: "Visited" })).level).toBe("property_verified");
    expect((await searchListings(q({ verified: "true" }), null)).total).toBe(1);

    const pub = await getPublicListing(id, null);
    expect(pub.listing.checks.every((c) => c.at)).toBe(true);
    expect(JSON.stringify(pub.listing.checks)).not.toMatch(/Called landlord|C of O/); // staff notes stay internal
    expect(pub.listing.lastConfirmedBy).toBe("homebase");

    expect((await revokeListingCheck(ver, id, "inspection", "Wrong building visited")).level).toBe("documents_reviewed");
    expect(await AuditLog.countDocuments({ resourceId: id, action: /admin.listing_check/ })).toBe(4);
  });

  it("approving a listing's ownership document records the ownership check (never an inspection)", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const doc = await uploadAsset(landlord, { kind: "verification_document", fileName: "deed.png", body: PNG(90) });
    const req = await submitVerification(landlord, { type: "ownership", listingId: id, documentAssetIds: [doc._id.toString()] });
    expect((await Listing.findById(id).lean())!.verification).toBe("pending");
    await decideVerification(await makeAdmin(["verification"]), req._id.toString(), { decision: "approved" });
    const l = (await Listing.findById(id).lean())!;
    expect(l.checks?.ownership?.at).toBeTruthy();
    expect(l.checks?.inspection ?? null).toBeNull();
    expect(l.verification).toBe("documents_reviewed");
  });
});

describe("admin entry, edits, media and moderation", () => {
  it("creates a draft for an existing landlord only, publishes only after a contact check, and audits edits", async () => {
    const admin = await makeAdmin(["moderation"]);
    await expect(adminCreateListing(admin, { landlordEmail: "nobody@example.test", sourceNote: "Called on 4 Nov via WhatsApp" }, listingData())).rejects.toThrow(/No active landlord/);
    const landlord = await makeUser("landlord");
    const l = await adminCreateListing(admin, { landlordEmail: landlord.email, sourceNote: "Landlord called our line on 4 Nov" }, listingData());
    expect(l).toMatchObject({ status: "draft", source: { channel: "admin_entry", note: "Landlord called our line on 4 Nov" } });
    expect(l.landlordId.toString()).toBe(landlord.userId);
    expect(await Notification.exists({ userId: landlord.userId, title: /added a draft/ })).toBeTruthy();

    const id = l._id.toString();
    await expect(moderateListing(admin, id, { action: "publish" })).rejects.toThrow(/contact check/);
    await recordListingCheck(admin, id, "contact", { method: "phone", note: "Confirmed rent and charges", confirmedPriceAndAvailability: true });
    await moderateListing(admin, id, { action: "publish" });
    const pub = await getPublicListing(id, null);
    expect(pub.listing.status).toBe("published");
    expect(pub.listing.images).toEqual([]); // honest "awaiting photographs" state

    // Admin photo upload + tagging, then delete keeps tags aligned.
    const a1 = await uploadAsset(admin, { kind: "listing_image", listingId: id, fileName: "a.png", body: PNG(201) });
    const a2 = await uploadAsset(admin, { kind: "listing_image", listingId: id, fileName: "b.png", body: PNG(202) });
    await adminSetListingMedia(admin, id, { imageAssetIds: [a2._id.toString(), a1._id.toString()], floorPlanAssetIds: [], imageCaptions: ["", ""], imageTags: ["kitchen", "exterior"] });
    expect((await Listing.findById(id).lean())!.imageTags).toEqual(["kitchen", "exterior"]);
    await deleteAsset(admin, a2._id.toString());
    const after = (await Listing.findById(id).lean())!;
    expect(after.imageAssetIds.map(String)).toEqual([a1._id.toString()]);
    expect(after.imageTags).toEqual(["exterior"]);
    await expect(uploadAsset(await makeAdmin(["users"]), { kind: "listing_image", listingId: id, fileName: "c.png", body: PNG(203) })).rejects.toThrow(/can't upload/);

    await expect(adminUpdateListing(admin, id, listingData({ rent: 2_000_000 }), "")).rejects.toThrow(/what you changed/);
    await adminUpdateListing(admin, id, { ...listingData({ rent: 2_000_000 }), address: { ...after.address, line1: after.address.line1 ?? undefined } }, "Corrected rent after call");
    const edit = await AuditLog.findOne({ resourceId: id, action: "admin.listing_edited" }).lean();
    expect(edit?.metadata).toMatchObject({ note: "Corrected rent after call" });
    expect((edit?.metadata as { changed: string[] }).changed).toContain("pricing");

    const detail = await adminGetListing(admin, id);
    expect(detail.trail.length).toBeGreaterThan(3);
  });

  it("suspends, restores, features and archives with reasons", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const admin = await makeAdmin(["moderation"]);
    await expect(moderateListing(admin, id, { action: "suspend" })).rejects.toThrow(/reason/);
    await moderateListing(admin, id, { action: "feature", featureDays: 7 });
    expect((await homepageSections(null)).featured).toHaveLength(1);
    await moderateListing(admin, id, { action: "suspend", note: "Several scam reports" });
    expect((await searchListings(q(), null)).total).toBe(0);
    await expect(getPublicListing(id, null)).rejects.toThrow(/not found/i);
    await expect(updateListing(landlord, id, listingData())).rejects.toThrow(/suspended/);
    const l = (await Listing.findById(id).lean())!;
    expect(l.featuredUntil).toBeNull();
    await moderateListing(admin, id, { action: "unsuspend" });
    expect((await searchListings(q(), null)).total).toBe(1);
    await moderateListing(admin, id, { action: "archive", note: "Let elsewhere" });
    expect((await Listing.findById(id).lean())!.status).toBe("removed");
  });

  it("dashboard counts by status, LGA, category and price range", async () => {
    const landlord = await makeUser("landlord");
    await publishedListing(landlord);
    await createListing(landlord, listingData());
    const s = await adminListingStats(await makeAdmin(["moderation"]));
    expect(s).toMatchObject({ published: 1, drafts: 1, totalSubmitted: 1 });
    expect(s.byLga).toEqual([{ label: "Lagos Mainland", n: 1 }]);
    expect(s.byCategory).toEqual([{ label: "two_bedroom", n: 1 }]);
    expect(s.byPrice.find((b) => b.label === "₦2m–₦5m")?.n).toBe(1);
    await expect(adminListingStats(await makeAdmin(["users"]))).rejects.toThrow(/permission/);
  });
});

describe("freshness", () => {
  it("reminds at 10 days, expires at 14, and the landlord's confirmation brings it back", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    await Listing.updateOne({ _id: id }, { $set: { lastConfirmedAt: new Date(Date.now() - 11 * DAY) } });
    expect(await scanListingFreshness()).toEqual({ expired: 0, reminded: 1 });
    expect(await scanListingFreshness()).toEqual({ expired: 0, reminded: 1 }); // same notification is deduped
    expect(await Notification.countDocuments({ userId: landlord.userId, title: /Still available/ })).toBe(1);
    await Listing.updateOne({ _id: id }, { $set: { lastConfirmedAt: new Date(Date.now() - 15 * DAY) } });
    expect((await scanListingFreshness()).expired).toBe(1);
    expect((await searchListings(q(), null)).total).toBe(0);
    expect((await getPublicListing(id, null)).listing.status).toBe("expired");
    expect((await confirmListing(landlord, id)).status).toBe("published");
    expect((await searchListings(q(), null)).items[0]!.lastConfirmedAt).toBeTruthy();
  });
});

describe("search, homepage and similar", () => {
  it("filters by LGA and student-friendly, sorts by recently updated, and builds honest homepage sections", async () => {
    const landlord = await makeUser("landlord");
    const empty = await homepageSections(null);
    expect(empty.total).toBe(0);
    expect([empty.featured, empty.recent, empty.verified, empty.student, empty.shared].every((x) => x.length === 0)).toBe(true);

    const yaba = await publishedListing(landlord, {}, 1);
    const hostelData = listingData({ title: "Akoka hostel rooms", category: "student_hostel", bedrooms: 1, accommodation: "shared", address: { state: "Lagos", lga: "Shomolu", neighbourhood: "Akoka", line1: "3 Unilag Road" } });
    const hostel = await publishedListing(landlord, hostelData, 2);
    expect((await searchListings(q({ lga: "Shomolu" }), null)).items.map((i) => i.id)).toEqual([hostel]);
    expect((await searchListings(q({ student_friendly: "true" }), null)).items.map((i) => i.id)).toEqual([hostel]);
    await Listing.updateOne({ _id: yaba }, { $set: { updatedAt: new Date(Date.now() + DAY) } }, { timestamps: false });
    expect((await searchListings(q({ sort: "updated" }), null)).items[0]!.id).toBe(yaba);

    const s = await homepageSections(null);
    expect(s.total).toBe(2);
    expect(s.student.map((c) => c.id)).toEqual([hostel]);
    expect(s.shared.map((c) => c.id)).toEqual([hostel]);
    expect(s.verified).toHaveLength(0); // nothing fully checked yet
    expect(s.areas.map((a) => a.neighbourhood).sort()).toEqual(["Akoka", "Yaba"]);

    const other = await publishedListing(landlord, { title: "Another Yaba flat", rent: 2_600_000 }, 3);
    expect((await similarListings(yaba, null)).map((c) => c.id)).toEqual([other]);
  });

  it("landlords tag their own photos", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const l = (await Listing.findById(id).lean())!;
    expect(l.imageTags).toEqual(["other", "other", "other"]);
    await setListingMedia(landlord, id, { imageAssetIds: l.imageAssetIds.map(String), floorPlanAssetIds: [], imageCaptions: [], imageTags: ["exterior", "kitchen", "bathroom"] });
    expect((await getPublicListing(id, null)).listing.images.map((i) => i.tag)).toEqual(["exterior", "kitchen", "bathroom"]);
  });
});

describe("bulk import and partners", () => {
  it("admin import: preview reports errors without saving, commit creates drafts for valid rows only", async () => {
    const landlord = await makeUser("landlord", { email: "owner@import.test" });
    const admin = await makeAdmin(["moderation"]);
    const file = csv([
      row({ landlord_email: "owner@import.test" }),
      row({ landlord_email: "owner@import.test", title: "Same flat twice" }),
      row({ landlord_email: "ghost@import.test", address: "8 Other Street" }),
      row({ landlord_email: "owner@import.test", lga: "Yaba", address: "9 Third Street" }),
      row({ landlord_email: "owner@import.test", address: "10 Fourth Street", verification_status: "Verified by agent", image_references: "https://example.com/a.jpg" }),
    ]);
    const p = await previewImport(admin, "batch.csv", file);
    expect(p).toMatchObject({ total: 5, valid: 2, invalid: 3 });
    expect(p.rows[1]!.errors.join()).toMatch(/Same property as row 2/);
    expect(p.rows[2]!.errors.join()).toMatch(/No active landlord account/);
    expect(p.rows[3]!.errors.join()).toMatch(/20 LGAs/);
    expect(await Listing.countDocuments()).toBe(0);

    const r = await commitImport(admin, "batch.csv", file);
    expect(r).toMatchObject({ created: 2, skipped: 3 });
    const listings = await Listing.find().lean();
    expect(listings.every((l) => l.status === "draft" && l.verification === "unverified" && l.source?.channel === "bulk_import" && l.landlordId.toString() === landlord.userId)).toBe(true);
    const withClaim = listings.find((l) => l.address.line1 === "10 Fourth Street")!;
    expect(withClaim.source?.note).toMatch(/not checked/);
    expect(withClaim.source?.imageRefs).toEqual(["https://example.com/a.jpg"]);
    expect(withClaim.imageAssetIds).toHaveLength(0); // never downloads photos from elsewhere
    expect(await ListingImportBatch.countDocuments()).toBe(1);
    // Re-importing the same file finds the existing records.
    expect((await previewImport(admin, "batch.csv", file)).valid).toBe(0);
    expect(await Notification.countDocuments({ userId: landlord.userId, title: /added 2 draft listings/ })).toBe(1);
  });

  it("only approved partners can import, and only their own properties", async () => {
    const partner = await makeUser("landlord");
    const file = csv([row(), row({ address: "11 Fifth Street", landlord_email: "someoneelse@x.test" })]);
    await expect(previewImport(partner, "p.csv", file)).rejects.toThrow(/approved property partners/);
    await expect(previewImport(await makeUser("tenant"), "p.csv", file)).rejects.toThrow(/approved property partners/);
    await applyForPartner(partner, { kind: "property_manager", company: "Acme Property Managers Ltd" });
    await expect(decidePartner(await makeAdmin(["moderation"]), partner.userId, { decision: "approved" })).rejects.toThrow(/permission/);
    await decidePartner(await makeAdmin(["verification"]), partner.userId, { decision: "approved", note: "CAC search matched" });
    const p = await previewImport(partner, "p.csv", file);
    expect(p).toMatchObject({ valid: 1, invalid: 1 });
    expect(p.rows[1]!.errors.join()).toMatch(/only import their own/);
    const r = await commitImport(partner, "p.csv", file);
    expect(r.created).toBe(1);
    const l = (await Listing.findOne().lean())!;
    expect(l.source?.channel).toBe("partner_import");
    // Approved partners are shown by company name.
    await (await import("@/server/models")).Asset.deleteMany({});
    for (let i = 0; i < 3; i++) await uploadAsset(partner, { kind: "listing_image", listingId: l._id.toString(), fileName: `${i}.png`, body: PNG(140 + i) });
    await (await import("@/server/services/listings")).submitListing(partner, l._id.toString());
    await moderateListing(await makeAdmin(["moderation"]), l._id.toString(), { action: "approve" });
    expect((await getPublicListing(l._id.toString(), null)).landlord?.partner).toEqual({ company: "Acme Property Managers Ltd", kind: "property_manager" });
    expect((await User.findById(partner.userId).lean())?.partner?.status).toBe("approved");
  });

  it("rejects oversized and unreadable files", async () => {
    const admin = await makeAdmin(["moderation"]);
    await expect(previewImport(admin, "x.csv", Buffer.alloc(3 * 1024 * 1024, 65))).rejects.toThrow(/2 MB/);
    await expect(previewImport(admin, "x.csv", Buffer.from("foo,bar\n1,2"))).rejects.toThrow(/Missing columns/);
    await expect(previewImport(admin, "x.xlsx", Buffer.from("PKnot really a zip"))).rejects.toThrow(/valid .xlsx/);
  });
});

describe("locations", () => {
  it("seeds idempotently and lets admins add, rename, move and hide neighbourhoods", async () => {
    expect((await neighbourhoodsByLga())["Lagos Mainland"]).toContain("Yaba"); // starter fallback before seeding
    const first = await seedNeighbourhoods();
    expect(first.added).toBeGreaterThan(100);
    expect((await seedNeighbourhoods()).added).toBe(0);
    const admin = await makeAdmin(["moderation"]);
    await expect(addNeighbourhood(await makeAdmin(["users"]), { lga: "Ikeja", name: "Computer Village", sortOrder: 5, active: true })).rejects.toThrow(/permission/);
    const n = await addNeighbourhood(admin, { lga: "Ikeja", name: "Computer Village", sortOrder: 5, active: true });
    await expect(addNeighbourhood(admin, { lga: "Ikeja", name: "computer village", sortOrder: 5, active: true })).rejects.toThrow(/already listed/);
    expect((await neighbourhoodsByLga()).Ikeja![0]).toBe("Computer Village");
    await updateNeighbourhood(admin, n._id.toString(), { lga: "Ikeja", name: "Otigba (Computer Village)", sortOrder: 5, active: false });
    expect((await neighbourhoodsByLga()).Ikeja).not.toContain("Otigba (Computer Village)");
    expect(await Neighbourhood.countDocuments({ active: false })).toBe(1);
    expect(await AuditLog.countDocuments({ resourceType: "Neighbourhood" })).toBe(2);
  });
});
