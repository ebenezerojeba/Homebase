import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { Asset, Conversation, Listing, Notification, User, ViewingBooking } from "@/server/models";
import { getAssetForActor, uploadAsset } from "@/server/services/assets";
import { createListing, getPublicListing, searchListings, searchQuery, submitListing, toggleSave, updateListing } from "@/server/services/listings";
import { sendMessage, startListingEnquiry } from "@/server/services/messaging";
import { blockUser, decideVerification, moderateListing, submitReport, submitVerification } from "@/server/services/trust";
import { addSlots, applyForListing, availableSlots, bookViewing, updateBooking } from "@/server/services/viewings";
import { iso, makeUser } from "../support/factories";
import { PNG, listingData, makeAdmin, publishedListing } from "../support/market";

const q = (o: Record<string, string> = {}) => searchQuery.parse(o);
const future = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe("listing lifecycle and moderation", () => {
  it("draft → needs photos → pending review → admin approves → searchable", async () => {
    const landlord = await makeUser("landlord");
    const l = await createListing(landlord, listingData());
    await expect(submitListing(landlord, l._id.toString())).rejects.toThrow(/at least 3 real photos/);
    for (let i = 0; i < 3; i++) await uploadAsset(landlord, { kind: "listing_image", listingId: l._id.toString(), fileName: `${i}.png`, body: PNG(i + 1) });
    expect((await submitListing(landlord, l._id.toString())).status).toBe("pending_review");
    expect((await searchListings(q(), null)).total).toBe(0);
    await expect(moderateListing(await makeAdmin(["verification"]), l._id.toString(), { action: "approve" })).rejects.toThrow(/permission/);
    await moderateListing(await makeAdmin(["moderation"]), l._id.toString(), { action: "approve" });
    const res = await searchListings(q(), null);
    expect(res.total).toBe(1);
    expect(res.items[0]!.noAgencyFee).toBe(true);
    expect((await Notification.findOne({ type: "listing_update" }).lean())?.title).toMatch(/live/);
  });

  it("identity-verified landlords publish immediately", async () => {
    const landlord = await makeUser("landlord");
    await User.updateOne({ _id: landlord.userId }, { $set: { identityVerifiedAt: new Date() } });
    const l = await createListing(landlord, listingData());
    for (let i = 0; i < 3; i++) await uploadAsset(landlord, { kind: "listing_image", listingId: l._id.toString(), fileName: `${i}.png`, body: PNG(40 + i) });
    expect((await submitListing(landlord, l._id.toString())).status).toBe("published");
  });

  it("enforces honest fees: no agency fee on direct listings; representatives must prove authority", async () => {
    expect(() => listingData({ pricing: { rentPeriod: "annual", rentNaira: 1_000_000, agencyFeeNaira: 100_000, upfrontMonths: 1, cautionDepositNaira: 0, serviceChargeAnnualNaira: 0, legalFeeNaira: 0, otherCharges: [], negotiable: false } })).toThrow(/can't charge an agency fee/);
    const agent = await makeUser("landlord");
    const l = await createListing(agent, listingData({ listingType: "authorised_representative", representative: { relationship: "agent" }, pricing: { rentPeriod: "annual", rentNaira: 1_000_000, agencyFeeNaira: 100_000, upfrontMonths: 1, cautionDepositNaira: 0, serviceChargeAnnualNaira: 0, legalFeeNaira: 0, otherCharges: [], negotiable: false } }));
    for (let i = 0; i < 3; i++) await uploadAsset(agent, { kind: "listing_image", listingId: l._id.toString(), fileName: `${i}.png`, body: PNG(60 + i) });
    await expect(submitListing(agent, l._id.toString())).rejects.toThrow(/authorised to advertise/);
    await uploadAsset(agent, { kind: "listing_authority_document", listingId: l._id.toString(), fileName: "letter.png", body: PNG(70) });
    await submitListing(agent, l._id.toString());
    const stored = await Listing.findById(l._id).lean();
    expect(stored?.noAgencyFee).toBe(false);
    expect(stored?.moveInTotalKobo).toBe(1_100_000_00);
  });

  it("material edits to a live listing go back to review", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const r = await updateListing(landlord, id, listingData({ address: { state: "Lagos", city: "Lagos", lga: "Eti-Osa", neighbourhood: "Lekki" } }));
    expect(r.status).toBe("pending_review");
  });

  it("other landlords can't edit or upload to a listing", async () => {
    const a = await makeUser("landlord");
    const b = await makeUser("landlord");
    const l = await createListing(a, listingData());
    await expect(updateListing(b, l._id.toString(), listingData())).rejects.toThrow(/not found/i);
    await expect(uploadAsset(b, { kind: "listing_image", listingId: l._id.toString(), fileName: "x.png", body: PNG(9) })).rejects.toThrow(/not found/i);
  });

  it("flags photos reused from another account's listing", async () => {
    const a = await makeUser("landlord");
    const b = await makeUser("landlord");
    await publishedListing(a, {}, 5);
    const l = await createListing(b, listingData());
    await uploadAsset(b, { kind: "listing_image", listingId: l._id.toString(), fileName: "stolen.png", body: PNG(50) });
    expect((await Listing.findById(l._id).lean())?.flags).toContain("duplicate_image");
  });
});

describe("search", () => {
  it("filters and sorts; existing parameters work together", async () => {
    const landlord = await makeUser("landlord");
    await publishedListing(landlord, { rent: 1_200_000, title: "Cosy mini flat in Surulere", category: "mini_flat", bedrooms: 1, address: { state: "Lagos", city: "Lagos", lga: "Surulere", neighbourhood: "Surulere" } }, 1);
    await publishedListing(landlord, { rent: 3_500_000, title: "Duplex in Lekki", category: "duplex", bedrooms: 4, address: { state: "Lagos", city: "Lagos", lga: "Eti-Osa", neighbourhood: "Lekki" } }, 2);
    await publishedListing(landlord, { rent: 2_000_000, title: "Two bedroom in Yaba", bedrooms: 2 }, 3);
    expect((await searchListings(q({ max_price: "2000000" }), null)).total).toBe(2);
    expect((await searchListings(q({ bedrooms: "2" }), null)).total).toBe(2);
    expect((await searchListings(q({ category: "duplex,mini_flat" }), null)).total).toBe(2);
    expect((await searchListings(q({ lga: "surulere" }), null)).items[0]!.title).toMatch(/Surulere/);
    expect((await searchListings(q({ q: "duplex" }), null)).items[0]!.title).toMatch(/Duplex/);
    const asc = await searchListings(q({ sort: "price_asc" }), null);
    expect(asc.items.map((i) => i.annualRentKobo)).toEqual([...asc.items.map((i) => i.annualRentKobo)].sort((x, y) => x - y));
    expect((await searchListings(q({ verified: "true" }), null)).total).toBe(0);
    const page = await searchListings(q({ page_size: "2", page: "2" }), null);
    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(3);
  });

  it("finds homes near an institution by distance", async () => {
    const { Institution } = await import("@/server/models");
    await Institution.create({ slug: "unilag", name: "University of Lagos", shortName: "UNILAG", city: "Lagos", state: "Lagos", location: { type: "Point", coordinates: [3.3896, 6.5158] }, campuses: ["Akoka"] });
    const landlord = await makeUser("landlord");
    await publishedListing(landlord, { title: "Akoka room near campus", location: { lat: 6.52, lng: 3.39 } }, 1);
    await publishedListing(landlord, { title: "Far away in Ajah", location: { lat: 6.47, lng: 3.57 } }, 2);
    const near = await searchListings(q({ institution: "unilag", distance_km: "3" }), null);
    expect(near.items.map((i) => i.title)).toEqual(["Akoka room near campus"]);
    expect((await Listing.findOne({ title: /Akoka/ }).lean())?.institutionIds).toHaveLength(1);
  });
});

describe("listing privacy and saves", () => {
  it("hides the street address until an inspection is confirmed; never exposes contact details", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    const anon = await getPublicListing(id, null);
    expect(anon.listing.address.line1).toBeNull();
    expect(anon.listing.addressHidden).toBe(true);
    expect(JSON.stringify(anon)).not.toContain(landlord.email);
    await addSlots(landlord, id, { starts: [future(48)], durationMinutes: 30 });
    const [slot] = await availableSlots(id);
    const b = await bookViewing(seeker, { slotId: slot!.id });
    expect((await getPublicListing(id, seeker)).listing.address.line1).toBeNull();
    await updateBooking(landlord, b._id.toString(), { action: "confirm" });
    expect((await getPublicListing(id, seeker)).listing.address.line1).toMatch(/^12 Secret Street/);
  });

  it("saves are per user and idempotent", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    await toggleSave(seeker, id, true);
    await toggleSave(seeker, id, true);
    expect((await Listing.findById(id).lean())?.stats.saves).toBe(1);
    expect((await searchListings(q(), seeker)).items[0]!.saved).toBe(true);
  });
});

describe("inspections", () => {
  it("prevents double booking and lets seekers reschedule", async () => {
    const landlord = await makeUser("landlord");
    const a = await makeUser("tenant");
    const b = await makeUser("tenant");
    const id = await publishedListing(landlord);
    await addSlots(landlord, id, { starts: [future(24), future(26)], durationMinutes: 30 });
    const [s1, s2] = await availableSlots(id);
    const first = await bookViewing(a, { slotId: s1!.id });
    await expect(bookViewing(b, { slotId: s1!.id })).rejects.toThrow(/just taken/);
    await expect(bookViewing(a, { slotId: s2!.id })).rejects.toThrow(/already have an inspection/);
    await bookViewing(a, { slotId: s2!.id, rescheduleFromId: first._id.toString() });
    expect((await availableSlots(id)).map((s) => s.id)).toEqual([s1!.id]);
    expect(await ViewingBooking.countDocuments({ active: true })).toBe(1);
  });

  it("only the landlord can confirm; outcomes only after the time", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    await addSlots(landlord, id, { starts: [future(30)], durationMinutes: 30 });
    const [s] = await availableSlots(id);
    const b = await bookViewing(seeker, { slotId: s!.id });
    await expect(updateBooking(seeker, b._id.toString(), { action: "confirm" })).rejects.toThrow();
    await updateBooking(landlord, b._id.toString(), { action: "confirm" });
    await expect(updateBooking(landlord, b._id.toString(), { action: "complete" })).rejects.toThrow(/after the inspection/);
    expect((await updateBooking(seeker, b._id.toString(), { action: "cancel", reason: "Found a place" })).status).toBe("cancelled");
  });

  it("one active application per listing", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    const input = { listingId: id, message: "I work nearby and would like to rent this flat from January.", moveInDate: iso(30), occupants: 1 };
    await applyForListing(seeker, input);
    await expect(applyForListing(seeker, input)).rejects.toThrow(/already have an application/);
  });
});

describe("marketplace messaging", () => {
  it("one enquiry thread per seeker per listing; blocks stop messages", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    const { conversationId } = await startListingEnquiry(seeker, id, "Hello, is this still available?");
    const again = await startListingEnquiry(seeker, id, "Following up");
    expect(again.conversationId).toBe(conversationId);
    expect(await Conversation.countDocuments({ kind: "listing" })).toBe(1);
    expect((await Listing.findById(id).lean())?.stats.enquiries).toBe(1);
    await blockUser(landlord, seeker.userId, true);
    await expect(sendMessage(seeker, conversationId, { body: "hi", attachmentAssetIds: [] })).rejects.toThrow(/can't message/);
    await expect(startListingEnquiry(seeker, id, "new")).rejects.toThrow(/can't contact/);
  });

  it("landlords can't start enquiries, and unverified seekers can't message", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    await expect(startListingEnquiry(await makeUser("landlord"), id, "hi")).rejects.toThrow();
    await expect(startListingEnquiry(await makeUser("tenant", { verified: false }), id, "hi")).rejects.toThrow(/verify/);
  });
});

describe("verification", () => {
  it("identity approval verifies the person, not the property", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    const doc = await uploadAsset(landlord, { kind: "verification_document", fileName: "id.png", body: PNG(80) });
    const r = await submitVerification(landlord, { type: "identity", documentAssetIds: [doc._id.toString()] });
    const admin = await makeAdmin(["verification"]);
    await decideVerification(admin, r._id.toString(), { decision: "approved" });
    expect((await User.findById(landlord.userId).lean())?.identityVerifiedAt).toBeTruthy();
    expect((await Listing.findById(id).lean())?.verification).toBe("unverified");
  });

  it("ownership review upgrades only that listing; documents stay private", async () => {
    const landlord = await makeUser("landlord");
    const other = await makeUser("tenant");
    const id = await publishedListing(landlord);
    const doc = await uploadAsset(landlord, { kind: "verification_document", fileName: "c-of-o.pdf", body: Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF") });
    const r = await submitVerification(landlord, { type: "ownership", listingId: id, documentAssetIds: [doc._id.toString()] });
    expect((await Listing.findById(id).lean())?.verification).toBe("pending");
    await expect(getAssetForActor(other, doc._id.toString())).rejects.toThrow(/not found/i);
    await expect(getAssetForActor(await makeAdmin(["moderation"]), doc._id.toString())).rejects.toThrow(/not found/i);
    await expect(getAssetForActor(await makeAdmin(["verification"]), doc._id.toString())).resolves.toBeTruthy();
    await decideVerification(await makeAdmin(["verification"]), r._id.toString(), { decision: "approved" });
    expect((await Listing.findById(id).lean())?.verification).toBe("documents_reviewed");
    expect((await Asset.findById(doc._id).lean())?.verificationRequestId?.toString()).toBe(r._id.toString());
  });
});

describe("reports", () => {
  it("three independent reports flag a listing for priority review", async () => {
    const landlord = await makeUser("landlord");
    const id = await publishedListing(landlord);
    for (let i = 0; i < 3; i++) await submitReport(await makeUser("tenant"), { targetType: "listing", targetId: id, reason: "scam" });
    expect((await Listing.findById(id).lean())?.flags).toContain("many_reports");
    await expect(submitReport(landlord, { targetType: "listing", targetId: id, reason: "scam" })).rejects.toThrow(/own content/);
  });

  it("can't report messages from conversations you're not in", async () => {
    const landlord = await makeUser("landlord");
    const seeker = await makeUser("tenant");
    const id = await publishedListing(landlord);
    const { conversationId } = await startListingEnquiry(seeker, id, "hello there");
    const { Message } = await import("@/server/models");
    const m = await Message.findOne({ conversationId }).lean();
    await expect(submitReport(await makeUser("tenant"), { targetType: "message", targetId: m!._id.toString(), reason: "spam" })).rejects.toThrow(/couldn't find/);
    await expect(submitReport(landlord, { targetType: "message", targetId: m!._id.toString(), reason: "spam" })).resolves.toBeTruthy();
    void mongoose;
  });
});
