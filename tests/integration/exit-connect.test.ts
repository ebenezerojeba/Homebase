import { describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { Asset, AuditLog, ExitEnquiry, ExitInspection, ExitListing, LandlordApproval, Notification, User } from "@/server/models";
import { devOutbox } from "@/server/providers/email";
import { uploadAsset } from "@/server/services/assets";
import { adminSetUserStatus } from "@/server/services/admin";
import { adminListExit, exitAnalytics, moderateExit, scanExitConnect } from "@/server/services/exit-admin";
import { approvalByToken, approveInput, approveListing, landlordApprovals, rejectListing, requestApproval } from "@/server/services/exit-approvals";
import { createExitEnquiry, listExitEnquiries, messageApplicant, updateExitEnquiry } from "@/server/services/exit-enquiries";
import { listInspections, requestInspection, updateInspection } from "@/server/services/exit-inspections";
import { createExitListing, exitListingInput, exitSearchQuery, getPublicExit, myExitListings, recordExitView, searchExit, setExitState, updateExitListing, type ExitListingInput } from "@/server/services/exit-listings";
import { sendMessage } from "@/server/services/messaging";
import { decideVerification, submitReport, submitVerification } from "@/server/services/trust";
import { iso, makeJoinedTenancy, makeUser } from "../support/factories";
import { PNG, makeAdmin, publishedListing } from "../support/market";

let flat = 0;
type Raw = Record<string, unknown>;
function data(over: Raw = {}): ExitListingInput {
  flat++;
  return exitListingInput.parse({
    type: "upcoming_vacancy",
    category: "two_bedroom",
    title: "Two-bedroom flat in Surulere",
    description: "Second-floor flat with good light, prepaid meter and a borehole. I am moving to Abuja for work.",
    address: { state: "Lagos", lga: "Surulere", neighbourhood: "Aguda", line1: `7 Hidden Crescent, Flat ${flat}` },
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["prepaid_meter", "borehole"],
    pricing: { rentNaira: 1_800_000, rentPeriod: "annual", cautionFeeNaira: 100_000, noAgencyFeeConfirmed: true },
    moveOutDate: iso(40),
    ...over,
  });
}
async function draft(tenant: Actor, over: Raw = {}, seed = 1) {
  const id = (await createExitListing(tenant, data(over)))._id.toString();
  for (let i = 0; i < 3; i++) await uploadAsset(tenant, { kind: "exit_listing_image", exitListingId: id, fileName: `e${i}.png`, body: PNG(100 + seed * 10 + i) });
  return id;
}
const LL = { landlordName: "Mrs Bello", landlordEmail: "bello@landlord.test" };
function tokenFromEmail() {
  const m = devOutbox.at(-1)!.text.match(/\/exit-connect\/approve\/([A-Za-z0-9_-]+)/);
  return m![1]!;
}
const YES = { capacity: "owner" as const, confirmsProperty: true as const, confirmsTenant: true as const, confirmsTerms: true as const };
const status = async (id: string) => (await ExitListing.findById(id).lean())!.status;
const at = (hours: number) => new Date(Date.now() + hours * 3600_000);

/** Tenant lists, landlord approves through the emailed link. */
async function approved(over: Raw = {}, seed = 1) {
  const tenant = await makeUser("tenant");
  const landlord = await makeUser("landlord");
  const id = await draft(tenant, over, seed);
  await requestApproval(tenant, id, LL);
  const { listingId } = await approveListing(landlord, (await LandlordApproval.findOne({ listingId: id, status: "pending" }).lean())!._id.toString(), { ...YES, token: tokenFromEmail() });
  expect(listingId).toBe(id);
  return { tenant, landlord, id };
}

describe("creating a listing", () => {
  it("starts as a draft that nobody else can see, with totals worked out by the server", async () => {
    const tenant = await makeUser("tenant");
    const id = await draft(tenant);
    const l = (await ExitListing.findById(id).lean())!;
    expect(l).toMatchObject({ status: "draft", approvalLevel: "none", totalUpfrontKobo: 1_900_000_00, noAgencyFee: true });
    await expect(getPublicExit(id, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getPublicExit(id, await makeUser("tenant"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await searchExit(exitSearchQuery.parse({}))).total).toBe(0);
  });
  it("is for tenants with a verified email, and validates the details", async () => {
    await expect(createExitListing(await makeUser("landlord"), data())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createExitListing(await makeUser("tenant", { verified: false }), data())).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(() => data({ address: { state: "Lagos", lga: "Nowhere", neighbourhood: "X", line1: "1 A" } })).toThrow();
    expect(() => data({ type: "room_replacement" })).toThrow();
    expect(() => data({ description: "Lovely home with a balcony. Christians only, please, no exceptions at all." })).toThrow();
    expect(() => data({ pricing: { rentNaira: 1_000_000, rentPeriod: "annual", agencyFeeNaira: 50_000, agencyFeeParty: "owner", noAgencyFeeConfirmed: true } })).toThrow();
  });
  it("blocks the same home twice for one tenant and flags it across accounts", async () => {
    const line1 = "9 Same Street, Flat 1";
    const address = { state: "Lagos", lga: "Surulere", neighbourhood: "Aguda", line1 };
    const a = await makeUser("tenant");
    const id = await draft(a, { address });
    await expect(createExitListing(a, data({ address }))).rejects.toMatchObject({ code: "CONFLICT" });
    await requestApproval(a, id, LL);
    const other = await createExitListing(await makeUser("tenant"), data({ address }));
    expect(other.flags).toContain("possible_duplicate");
  });
  it("flags photos copied from another person's listing", async () => {
    await draft(await makeUser("tenant"), {}, 5);
    const copied = await draft(await makeUser("tenant"), {}, 5);
    expect((await ExitListing.findById(copied).lean())!.flags).toContain("duplicate_image");
  });
});

describe("landlord approval", () => {
  it("emails only the landlord and shows the listing as pending, never approved", async () => {
    const tenant = await makeUser("tenant");
    const id = await draft(tenant);
    const r = await requestApproval(tenant, id, LL);
    expect(JSON.stringify(r)).not.toContain(tokenFromEmail());
    expect(devOutbox.at(-1)!.to.email).toBe(LL.landlordEmail);
    const card = (await searchExit(exitSearchQuery.parse({}))).items[0]!;
    expect(card).toMatchObject({ status: "pending_landlord_approval", approvalLevel: "pending", category: "upcoming_vacancy" });
    expect((await searchExit(exitSearchQuery.parse({ approved: "1" }))).total).toBe(0);
  });
  it("needs photos and somebody else's contact details", async () => {
    const tenant = await makeUser("tenant");
    const bare = (await createExitListing(tenant, data()))._id.toString();
    await expect(requestApproval(tenant, bare, LL)).rejects.toMatchObject({ code: "VALIDATION" });
    const id = await draft(tenant);
    await expect(requestApproval(tenant, id, {})).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(requestApproval(tenant, id, { ...LL, landlordEmail: tenant.email })).rejects.toMatchObject({ code: "VALIDATION" });
  });
  it("can't be answered by the tenant, a stranger, or an account sharing the tenant's phone", async () => {
    const tenant = await makeUser("tenant");
    const id = await draft(tenant);
    await requestApproval(tenant, id, LL);
    const token = tokenFromEmail();
    const approval = (await LandlordApproval.findOne({ listingId: id }).lean())!._id.toString();
    const stranger = await makeUser("landlord");
    await expect(approveListing(tenant, approval, { ...YES, token })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(approveListing(stranger, approval, YES)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(approveListing(stranger, approval, { ...YES, token: `${token}x` })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await User.updateMany({ _id: { $in: [tenant.userId, stranger.userId] } }, { $set: { phone: "+2348012345678" } });
    await expect(approveListing(stranger, approval, { ...YES, token })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await status(id)).toBe("pending_landlord_approval");
    expect(approveInput.safeParse({ ...YES, confirmsProperty: false }).success).toBe(false);
  });
  it("says 'unconfirmed' until the landlord's identity is checked, then upgrades", async () => {
    const { landlord, id } = await approved();
    expect(await ExitListing.findById(id).lean()).toMatchObject({ status: "landlord_approved", approvalLevel: "unconfirmed" });
    const doc = await uploadAsset(landlord, { kind: "verification_document", fileName: "id.png", body: PNG(9) });
    const v = await submitVerification(landlord, { type: "identity", documentAssetIds: [doc._id.toString()] });
    await decideVerification(await makeAdmin(), v._id.toString(), { decision: "approved" });
    expect((await ExitListing.findById(id).lean())!.approvalLevel).toBe("confirmed");
    expect((await getPublicExit(id, null)).listing.checks).toMatchObject({ landlordIdentity: true, ownership: null });
  });
  it("uses the landlord on a Homebase tenancy and nobody else", async () => {
    const landlord = await makeUser("landlord");
    const { tenant, tenancyId } = await makeJoinedTenancy(landlord);
    const id = await draft(tenant, { tenancyId, address: { state: "Lagos", lga: "Eti-Osa", neighbourhood: "Lekki Phase 1", line1: "Somewhere else entirely" } });
    expect((await ExitListing.findById(id).lean())!.address.line1).toBe("12 Admiralty Way");
    await requestApproval(tenant, id, { landlordName: "Fake Person", landlordEmail: "fake@landlord.test" });
    expect(devOutbox.at(-1)!.to.email).toBe(landlord.email);
    const [view] = await landlordApprovals(landlord);
    await expect(approveListing(await makeUser("landlord"), view!.id, { ...YES, token: tokenFromEmail() })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await approveListing(landlord, view!.id, YES)).toMatchObject({ approvalLevel: "confirmed" });
  });
  it("works once, and a decline goes back to the tenant with the reason", async () => {
    const tenant = await makeUser("tenant");
    const landlord = await makeUser("landlord");
    const id = await draft(tenant);
    await requestApproval(tenant, id, LL);
    const token = tokenFromEmail();
    const view = (await approvalByToken(token))!;
    await rejectListing(landlord, view.id, { token, note: "I am moving back in" });
    expect(await approvalByToken(token)).toBeNull();
    await expect(approveListing(landlord, view.id, { ...YES, token })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await status(id)).toBe("landlord_rejected");
    expect((await Notification.findOne({ userId: tenant.userId, type: "exit_approval" }).lean())!.body).toBe("I am moving back in");
    await requestApproval(tenant, id, { landlordName: "Another", landlordEmail: "another@landlord.test" });
    expect((await ExitListing.findById(id).lean())!.flags).toContain("approver_changed");
  });
  it("loses approval when the rent changes, but not when the description does", async () => {
    const { tenant, id } = await approved();
    const l = (await ExitListing.findById(id).lean())!;
    const same = { address: { state: l.address.state, lga: l.address.lga, neighbourhood: l.address.neighbourhood, line1: l.address.line1! } };
    expect(await updateExitListing(tenant, id, data({ ...same, description: "A longer and better description of the same flat, with nothing else changed." }))).toEqual({ approvalReset: false });
    expect(await status(id)).toBe("landlord_approved");
    expect(await updateExitListing(tenant, id, data({ ...same, pricing: { rentNaira: 2_500_000, rentPeriod: "annual", noAgencyFeeConfirmed: true } }))).toEqual({ approvalReset: true });
    expect(await ExitListing.findById(id).lean()).toMatchObject({ status: "draft", approvalLevel: "none", approvedAt: null });
  });
});

describe("finding homes", () => {
  it("mixes tenant and landlord listings, filters and sorts them, and hides the address", async () => {
    const landlord = await makeUser("landlord");
    const direct = await publishedListing(landlord, { rent: 3_000_000 });
    const { id } = await approved({}, 2);
    const all = await searchExit(exitSearchQuery.parse({ sort: "earliest" }));
    expect(all.items.map((i) => [i.id, i.category])).toEqual([[direct, "direct_landlord"], [id, "upcoming_vacancy"]]);
    expect(all.items[0]!.href).toBe(`/homes/${direct}`);
    expect(JSON.stringify(all)).not.toContain("Hidden Crescent");
    const ids = async (q: Raw) => (await searchExit(exitSearchQuery.parse(q))).items.map((i) => i.id);
    expect(await ids({ lga: "Surulere" })).toEqual([id]);
    expect(await ids({ max: "2000000" })).toEqual([id]);
    expect(await ids({ availability: "now" })).toEqual([direct]);
    expect(await ids({ availability: "upcoming", amenities: "borehole" })).toEqual([id]);
    expect(await ids({ category: "direct_landlord" })).toEqual([direct]);
    expect(await ids({ q: "agu" })).toEqual([id]);
    expect(await ids({ approved: "1" })).toEqual([]);
    expect((await searchExit(exitSearchQuery.parse({ pageSize: "1", page: "2" }))).items).toHaveLength(1);
  });
  it("counts one view per person per day and pauses cleanly", async () => {
    const { tenant, id } = await approved();
    await recordExitView(id, null, "1.1.1.1");
    await recordExitView(id, null, "1.1.1.1");
    await recordExitView(id, null, "2.2.2.2");
    await recordExitView(id, tenant, null);
    expect((await ExitListing.findById(id).lean())!.stats.views).toBe(2);
    await setExitState(tenant, id, { action: "pause" });
    await expect(getPublicExit(id, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await setExitState(tenant, id, { action: "resume" });
    expect((await getPublicExit(id, null)).listing.address.line1).toBeNull();
  });
});

describe("enquiries and the landlord's choice", () => {
  it("runs from enquiry to a recorded conversion, with the landlord deciding", async () => {
    const { tenant, landlord, id } = await approved();
    const [a, b] = [await makeUser("tenant"), await makeUser("tenant")];
    const first = await createExitEnquiry(a, id, { message: "Is it still free?", interested: false });
    const again = await createExitEnquiry(a, id, { message: "Please consider me", interested: true });
    expect(again).toEqual(first);
    await createExitEnquiry(b, id, { message: "Me too", interested: true });
    expect(await ExitEnquiry.countDocuments({ listingId: id })).toBe(2);
    await expect(createExitEnquiry(tenant, id, { message: "Hi", interested: false })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(updateExitEnquiry(tenant, first.enquiryId!, { action: "approve" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateExitEnquiry(await makeUser("landlord"), first.enquiryId!, { action: "approve" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setExitState(tenant, id, { action: "mark_occupied" })).rejects.toMatchObject({ code: "CONFLICT" });
    await updateExitEnquiry(tenant, first.enquiryId!, { action: "shortlist" });
    const seen = await listExitEnquiries(landlord, { box: "received", page: 1, pageSize: 20 });
    expect(seen.total).toBe(2);
    expect(JSON.stringify(seen)).not.toContain(a.email);
    const chat = await messageApplicant(landlord, first.enquiryId!);
    expect(chat.conversationId).not.toBe(first.conversationId);
    await sendMessage(landlord, chat.conversationId, { body: "Hello", attachmentAssetIds: [] });
    await updateExitEnquiry(landlord, first.enquiryId!, { action: "approve" });
    expect(await ExitListing.findById(id).lean()).toMatchObject({ status: "reserved" });
    expect(await Notification.countDocuments({ userId: b.userId, type: "exit_listing_update", title: /Reserved/ })).toBe(1);
    await expect(setExitState(tenant, id, { action: "withdraw" })).rejects.toMatchObject({ code: "CONFLICT" });
    await setExitState(landlord, id, { action: "mark_occupied" });
    expect(await ExitListing.findById(id).lean()).toMatchObject({ status: "occupied", converted: true });
    expect(await ExitEnquiry.countDocuments({ listingId: id, active: true })).toBe(0);
    expect(await exitAnalytics(await makeAdmin())).toMatchObject({ conversions: 1, enquiries: 2, interested: 2, averageDaysToReplace: 0 });
    expect(await AuditLog.countDocuments({ action: "exit_enquiry.approve" })).toBe(1);
  });
  it("reopens when the chosen tenant drops out, and only one person can be chosen", async () => {
    const { landlord, id } = await approved();
    const [a, b] = [await makeUser("tenant"), await makeUser("tenant")];
    const ea = await createExitEnquiry(a, id, { message: "Me", interested: true });
    const eb = await createExitEnquiry(b, id, { message: "Me", interested: true });
    const results = await Promise.allSettled([updateExitEnquiry(landlord, ea.enquiryId!, { action: "approve" }), updateExitEnquiry(landlord, eb.enquiryId!, { action: "approve" })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const chosen = (await ExitEnquiry.findOne({ listingId: id, status: "approved" }).lean())!;
    await updateExitEnquiry(chosen.seekerId.toString() === a.userId ? a : b, chosen._id.toString(), { action: "withdraw" });
    expect(await ExitListing.findById(id).lean()).toMatchObject({ status: "active", reservedForId: null });
  });
});

describe("inspections", () => {
  it("opens after approval, prevents duplicates and double booking, and reveals the address once confirmed", async () => {
    const tenant = await makeUser("tenant");
    const pending = await draft(tenant, {}, 3);
    await requestApproval(tenant, pending, LL);
    const seeker = await makeUser("tenant");
    await expect(requestInspection(seeker, pending, { startsAt: at(30) })).rejects.toMatchObject({ code: "CONFLICT" });

    const { tenant: host, id } = await approved();
    const time = at(30);
    const r = await requestInspection(seeker, id, { startsAt: time });
    await expect(requestInspection(seeker, id, { startsAt: at(50) })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(requestInspection(seeker, id, { startsAt: at(1) })).rejects.toMatchObject({ code: "VALIDATION" });
    const rival = await makeUser("tenant");
    const r2 = await requestInspection(rival, id, { startsAt: time });
    await expect(updateInspection(seeker, r.inspectionId, { action: "confirm" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(updateInspection(rival, r.inspectionId, { action: "cancel" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await getPublicExit(id, seeker)).listing.address.line1).toBeNull();
    await updateInspection(host, r.inspectionId, { action: "confirm" });
    expect((await getPublicExit(id, seeker)).listing.address.line1).toContain("Hidden Crescent");
    expect((await getPublicExit(id, rival)).listing.address.line1).toBeNull();
    await expect(updateInspection(host, r2.inspectionId, { action: "confirm" })).rejects.toMatchObject({ code: "CONFLICT" });
    await updateInspection(host, r2.inspectionId, { action: "propose", startsAt: at(40) });
    await updateInspection(rival, r2.inspectionId, { action: "confirm" });
    await expect(updateInspection(host, r.inspectionId, { action: "complete" })).rejects.toMatchObject({ code: "CONFLICT" });
    await updateInspection(seeker, r.inspectionId, { action: "cancel" });
    expect((await getPublicExit(id, seeker)).listing.address.line1).toBeNull();
    expect((await listInspections(host, { box: "hosting", page: 1, pageSize: 20 })).total).toBe(2);
  });
});

describe("safety and upkeep", () => {
  it("lets people report, moderators remove, and suspends listings with the account", async () => {
    const { tenant, id } = await approved();
    const seeker = await makeUser("tenant");
    await createExitEnquiry(seeker, id, { message: "Hello", interested: true });
    expect(await submitReport(seeker, { targetType: "exit_listing", targetId: id, reason: "scam" })).toHaveProperty("reportId");
    const admin = await makeAdmin();
    await expect(moderateExit(await makeAdmin(["analytics"]), id, { action: "remove", note: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await adminSetUserStatus(admin, tenant.userId, "deactivated", "Fraud report");
    expect((await searchExit(exitSearchQuery.parse({}))).total).toBe(0);
    await moderateExit(admin, id, { action: "remove", note: "Not the tenant's home" });
    expect(await status(id)).toBe("withdrawn");
    await expect(getPublicExit(id, seeker)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await adminListExit(admin, { page: 1 })).total).toBe(1);
  });
  it("expires stale approvals and listings, reminds visitors, and is safe to run twice", async () => {
    const tenant = await makeUser("tenant");
    const waiting = await draft(tenant, {}, 4);
    await requestApproval(tenant, waiting, LL);
    await LandlordApproval.updateOne({ listingId: waiting }, { $set: { expiresAt: at(-1) } });
    const { tenant: owner, id } = await approved();
    const visit = await requestInspection(await makeUser("tenant"), id, { startsAt: at(20) });
    await updateInspection(owner, visit.inspectionId, { action: "confirm" });
    const { id: old, tenant: oldOwner } = await approved({}, 6);
    await ExitListing.updateOne({ _id: old }, { $set: { expiresAt: at(-1) } });
    expect(await scanExitConnect()).toMatchObject({ approvalsExpired: 1, expired: 1, reminded: 1 });
    expect(await scanExitConnect()).toMatchObject({ approvalsExpired: 0, expired: 0, reminded: 0 });
    expect(await status(waiting)).toBe("draft");
    expect(await status(old)).toBe("expired");
    await setExitState(oldOwner, old, { action: "renew" });
    expect(await status(old)).toBe("active");
    expect((await ExitInspection.findById(visit.inspectionId).lean())!.remindedAt).toBeTruthy();
  });
  it("records proof of tenancy separately from approval, and keeps uploads to the owner", async () => {
    const tenant = await makeUser("tenant");
    const id = await draft(tenant);
    await expect(uploadAsset(await makeUser("tenant"), { kind: "exit_listing_image", exitListingId: id, fileName: "x.png", body: PNG(77) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const doc = await uploadAsset(tenant, { kind: "verification_document", fileName: "bill.png", body: PNG(8) });
    expect((await Asset.findById(doc._id).lean())!.access).toBe("private");
    const v = await submitVerification(tenant, { type: "tenancy", exitListingId: id, documentAssetIds: [doc._id.toString()] });
    await decideVerification(await makeAdmin(), v._id.toString(), { decision: "approved" });
    const l = (await ExitListing.findById(id).lean())!;
    expect(l.checks.tenancy?.method).toBe("documents");
    expect(l.approvalLevel).toBe("none");
    expect((await myExitListings(tenant))[0]!.photos).toBe(3);
  });
});
