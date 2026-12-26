import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "@/lib/env";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { APPROVAL_TTL_DAYS, EXIT_MIN_PHOTOS, exitExpiry, type ApprovalLevel } from "@/lib/exit-connect";
import { logger } from "@/lib/logger";
import { email as emailSchema, nigerianPhone, personName, shortText } from "@/lib/validation";
import type { Actor } from "@/server/auth/actor";
import { generateToken, hashToken } from "@/server/auth/crypto";
import { rateLimit } from "@/server/auth/rate-limit";
import { connectDb, withTransaction } from "@/server/db";
import { ExitListing, LandlordApproval, User, type ILandlordApproval } from "@/server/models";
import { emailProvider, renderEmail } from "@/server/providers/email";
import { assertId } from "./access";
import { audit } from "./audit";
import { getOwnExit, notifyInterested, termsOf, transition, type ExitDoc } from "./exit-listings";
import { imageUrls } from "./listings";
import { notify } from "./notifications";

type ApprovalDoc = ILandlordApproval & { _id: mongoose.Types.ObjectId };

/** Landlord details are needed only when the listing did not start from a Homebase tenancy. */
export const requestApprovalInput = z.object({
  landlordName: personName.optional(),
  landlordEmail: emailSchema.optional(),
  landlordPhone: nigerianPhone.optional(),
});

/**
 * Ask the landlord to approve. The link goes only to the landlord: the tenant never receives it, and
 * the response never includes it, so a tenant can't approve their own listing with it.
 */
export async function requestApproval(actor: Actor, listingId: string, input: z.infer<typeof requestApprovalInput>) {
  const l = await getOwnExit(actor, listingId);
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address first");
  const resend = l.status === "pending_landlord_approval";
  if (!resend && l.status !== "draft" && l.status !== "landlord_rejected") throw errors.conflict("This listing doesn't need a new approval");
  if (l.imageAssetIds.length < EXIT_MIN_PHOTOS) throw errors.validation(`Add at least ${EXIT_MIN_PHOTOS} photos first`, { photos: [`Add at least ${EXIT_MIN_PHOTOS} photos`] });

  let landlord: { id: mongoose.Types.ObjectId | null; name: string; email: string; phone: string | null };
  if (l.tenancyId) {
    // The landlord is already proven by the tenancy record, so nobody else can be named instead.
    const u = await User.findOne({ _id: l.landlordId, status: "active" }).select("name email").lean();
    if (!u) throw errors.conflict("Your landlord's Homebase account is no longer active");
    landlord = { id: u._id, name: u.name, email: u.email, phone: null };
  } else {
    if (!input.landlordName || !input.landlordEmail) {
      throw errors.validation("Enter your landlord's details", { ...(input.landlordName ? {} : { landlordName: ["Enter your landlord's name"] }), ...(input.landlordEmail ? {} : { landlordEmail: ["Enter your landlord's email"] }) });
    }
    const me = await User.findById(actor.userId).select("phone").lean();
    if (input.landlordEmail === actor.email.toLowerCase()) throw errors.validation("This is your own email address", { landlordEmail: ["Enter your landlord's email, not yours"] });
    if (input.landlordPhone && me?.phone === input.landlordPhone) throw errors.validation("This is your own phone number", { landlordPhone: ["Enter your landlord's number, not yours"] });
    const account = await User.findOne({ email: input.landlordEmail, role: "landlord", status: "active", emailVerifiedAt: { $ne: null } }).select("_id").lean();
    landlord = { id: account?._id ?? null, name: input.landlordName, email: input.landlordEmail, phone: input.landlordPhone ?? null };
  }
  await rateLimit({ bucket: "exit-approval", limit: 6, windowSeconds: 86400 }, actor.userId);

  const now = new Date();
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + APPROVAL_TTL_DAYS * 86400_000);
  // Naming a different "landlord" after a refusal is a warning sign for moderators.
  const refused = await LandlordApproval.findOne({ listingId: l._id, status: { $in: ["rejected", "revoked"] } }).sort({ createdAt: -1 }).select("landlordEmail").lean();
  const flags = refused && refused.landlordEmail !== landlord.email ? [...new Set([...l.flags, "approver_changed"])] : l.flags;
  let approvalId = "";
  try {
    await withTransaction(async (session) => {
      const s = session ?? undefined;
      await LandlordApproval.updateMany({ listingId: l._id, status: "pending" }, { $set: { status: "superseded" } }, { session: s });
      const [a] = await LandlordApproval.create(
        [{ listingId: l._id, tenantId: actor.userId, landlordId: landlord.id, landlordName: landlord.name, landlordEmail: landlord.email, landlordPhone: landlord.phone, tokenHash: hashToken(token), termsVersion: l.termsVersion, terms: termsOf(l), expiresAt, basis: l.tenancyId ? "homebase_tenancy" : "secure_link" }],
        { session: s },
      );
      approvalId = a!._id.toString();
      const set = { approvalLevel: "pending", approvedAt: null, flags, firstPublishedAt: l.firstPublishedAt ?? now, expiresAt: exitExpiry(l.availableFrom, now), expiryWarnedAt: null, ...(l.tenancyId ? {} : { landlordId: null }) };
      if (resend) await ExitListing.updateOne({ _id: l._id, status: l.status }, { $set: set }, { session: s });
      else await transition(l, "pending_landlord_approval", "owner", set, session);
    });
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict("A request was just sent. Refresh the page.");
    throw e;
  }
  await audit(actor, "exit_approval.requested", "LandlordApproval", approvalId, { listingId, basis: l.tenancyId ? "homebase_tenancy" : "secure_link", resend });

  const first = actor.name.split(" ")[0]!;
  const { text, html } = renderEmail({
    heading: "Your tenant is asking for your approval",
    paragraphs: [
      `Hello ${landlord.name},`,
      `${actor.name} says they rent a home from you in ${l.address.neighbourhood}, and they plan to move out. They would like to list it on ${env().APP_NAME} so you have someone ready when it's empty.`,
      "Nothing is approved until you say so. You choose the next tenant, and nobody can collect rent for you through this listing.",
      `This private link is for you only and expires in ${APPROVAL_TTL_DAYS} days. Please don't forward it.`,
    ],
    cta: { label: "Review the request", url: `${env().APP_URL}/exit-connect/approve/${encodeURIComponent(token)}` },
    footerNote: `You received this because ${first} named you as their landlord. If you don't know them, open the link and decline, or ignore this email.`,
  });
  let emailed = false;
  try {
    await emailProvider().send({ to: { email: landlord.email, name: landlord.name }, subject: `${actor.name} is asking for your approval`, text, html });
    emailed = true;
  } catch (e) {
    logger.warn("exit_approval_email_failed", { approvalId, error: e });
  }
  if (landlord.id) {
    await notify({ userId: landlord.id.toString(), type: "exit_approval", title: `${first} asked you to approve a listing`, body: `${l.title}. Check the property, the tenant and the rent before you decide.`, link: "/landlord/exit-connect", relatedResourceId: l._id.toString(), dedupeKey: `exit-approval:${approvalId}` });
  }
  return { approvalId, emailed, expiresAt };
}

async function approvalView(a: ApprovalDoc) {
  const [l, tenant] = await Promise.all([ExitListing.findById(a.listingId).lean() as Promise<ExitDoc | null>, User.findById(a.tenantId).select("name identityVerifiedAt").lean()]);
  if (!l) return null;
  const urls = await imageUrls(l.imageAssetIds.slice(0, 8), 640);
  return {
    id: a._id.toString(),
    listingId: l._id.toString(),
    status: a.status,
    basis: a.basis,
    landlordName: a.landlordName,
    expiresAt: a.expiresAt,
    createdAt: a.createdAt,
    decidedAt: a.decidedAt ?? null,
    note: a.note ?? null,
    tenantName: tenant?.name ?? "Former user",
    tenantIdentityVerified: Boolean(tenant?.identityVerifiedAt),
    listing: {
      title: l.title,
      description: l.description,
      type: l.type,
      category: l.category,
      status: l.status,
      address: l.address,
      pricing: l.pricing,
      annualRentKobo: l.annualRentKobo,
      totalUpfrontKobo: l.totalUpfrontKobo,
      moveOutDate: l.moveOutDate,
      availableFrom: l.availableFrom,
      maxOccupants: l.room?.maxOccupants ?? null,
      landlordInformed: l.landlordInformed,
      images: l.imageAssetIds.slice(0, 8).map((x) => urls.get(x.toString()) ?? `/api/assets/${x}?w=640`),
    },
  };
}
export type ApprovalView = NonNullable<Awaited<ReturnType<typeof approvalView>>>;

/** What a landlord sees from the emailed link, before signing in. Null for any link that no longer works. */
export async function approvalByToken(token: string): Promise<ApprovalView | null> {
  await connectDb();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const a = (await LandlordApproval.findOne({ tokenHash: hashToken(token), status: "pending", expiresAt: { $gt: new Date() } }).lean()) as ApprovalDoc | null;
  return a ? approvalView(a) : null;
}

export async function landlordApprovals(actor: Actor) {
  if (actor.role !== "landlord") throw errors.forbidden();
  await connectDb();
  const rows = (await LandlordApproval.find({ landlordId: actor.userId, status: { $in: ["pending", "approved", "rejected", "revoked"] } }).sort({ createdAt: -1 }).limit(50).lean()) as ApprovalDoc[];
  const now = new Date();
  const views = await Promise.all(rows.filter((r) => r.status !== "pending" || r.expiresAt > now).map(approvalView));
  return views.filter((v): v is ApprovalView => v !== null);
}

const decisionBase = { token: z.string().max(100).optional(), note: shortText(1000).optional() };
export const approveInput = z.object({
  ...decisionBase,
  capacity: z.enum(["owner", "authorised_manager"], { error: "Say whether you own or manage this property" }),
  confirmsProperty: z.literal(true, { error: "Confirm that this is your property" }),
  confirmsTenant: z.literal(true, { error: "Confirm that this person is your tenant" }),
  confirmsTerms: z.literal(true, { error: "Confirm the rent, fees and dates" }),
});
export const rejectInput = z.object({ ...decisionBase, note: shortText(1000).min(3, "Tell the tenant why") });

/** Finds a pending request this person is allowed to decide. Anything else looks like it doesn't exist. */
async function pendingFor(actor: Actor, id: string, token?: string): Promise<{ a: ApprovalDoc; l: ExitDoc; approver: { identityVerified: boolean } }> {
  await connectDb();
  if (actor.role !== "landlord") throw errors.forbidden("Sign in with a landlord account to decide on this request");
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address before deciding on this request");
  const a = (await LandlordApproval.findOne({ _id: assertId(id) }).select("+tokenHash").lean()) as ApprovalDoc | null;
  const named = a?.landlordId?.toString() === actor.userId;
  // A tenancy names its landlord, so a forwarded link is worthless to anyone else.
  const byLink = a?.basis === "secure_link" && Boolean(token) && hashToken(token!) === a.tokenHash;
  if (!a || (!named && !byLink)) throw errors.notFound("Request not found");
  if (a.tenantId.toString() === actor.userId) throw errors.forbidden("You can't approve your own listing");
  if (a.status !== "pending") throw errors.conflict("This request has already been answered or replaced");
  if (a.expiresAt <= new Date()) throw errors.conflict("This request has expired. Ask your tenant to send a new one.");
  const [tenant, approver, l] = await Promise.all([User.findById(a.tenantId).select("phone").lean(), User.findById(actor.userId).select("phone identityVerifiedAt").lean(), ExitListing.findById(a.listingId).lean() as Promise<ExitDoc | null>]);
  if (tenant?.phone && approver?.phone && tenant.phone === approver.phone) {
    await ExitListing.updateOne({ _id: a.listingId }, { $addToSet: { flags: "approver_shares_phone" } });
    throw errors.forbidden("This account shares a phone number with the tenant, so it can't decide on this request. Contact support if this is a mistake.");
  }
  if (!l || l.status !== "pending_landlord_approval" || l.termsVersion !== a.termsVersion) throw errors.conflict("The listing changed after this request was sent. Ask your tenant to send a new one.");
  return { a, l, approver: { identityVerified: Boolean(approver?.identityVerifiedAt) } };
}

export async function approveListing(actor: Actor, id: string, input: z.infer<typeof approveInput>) {
  const { a, l, approver } = await pendingFor(actor, id, input.token);
  const now = new Date();
  // "Landlord approved" is only claimed when Homebase knows who the landlord is.
  const level: ApprovalLevel = a.basis === "homebase_tenancy" || approver.identityVerified ? "confirmed" : "unconfirmed";
  await withTransaction(async (session) => {
    const s = session ?? undefined;
    const claimed = await LandlordApproval.updateOne(
      { _id: a._id, status: "pending" },
      { $set: { status: "approved", landlordId: actor.userId, decidedAt: now, decidedBy: actor.userId, capacity: input.capacity, note: input.note ?? null, approverIdentityVerified: approver.identityVerified } },
      { session: s },
    );
    if (!claimed.modifiedCount) throw errors.conflict("This request has already been answered");
    await transition(l, "landlord_approved", "landlord", { approvalLevel: level, approvedAt: now, landlordId: new mongoose.Types.ObjectId(actor.userId), expiresAt: exitExpiry(l.availableFrom, now) }, session);
    await audit(actor, "exit_approval.approved", "LandlordApproval", a._id.toString(), { listingId: l._id.toString(), level, basis: a.basis, capacity: input.capacity }, session);
  });
  await notify({ userId: l.ownerId.toString(), type: "exit_approval", title: `Landlord approved: ${l.title}`, body: "You can now accept inspections. Your landlord will choose the next tenant.", link: `/tenant/exit-connect/${l._id}`, relatedResourceId: l._id.toString(), dedupeKey: `exit-decided:${a._id}` });
  await notifyInterested(l, `approved:${a._id}`, `Approved: ${l.title}`, level === "confirmed" ? "The landlord approved this listing. You can now request an inspection." : "The listing was approved through our secure link, but Homebase has not confirmed who the landlord is. You can request an inspection.");
  return { status: "landlord_approved" as const, approvalLevel: level, listingId: l._id.toString() };
}

export async function rejectListing(actor: Actor, id: string, input: z.infer<typeof rejectInput>) {
  const { a, l } = await pendingFor(actor, id, input.token);
  const now = new Date();
  await withTransaction(async (session) => {
    const claimed = await LandlordApproval.updateOne({ _id: a._id, status: "pending" }, { $set: { status: "rejected", landlordId: actor.userId, decidedAt: now, decidedBy: actor.userId, note: input.note } }, { session: session ?? undefined });
    if (!claimed.modifiedCount) throw errors.conflict("This request has already been answered");
    await transition(l, "landlord_rejected", "landlord", { approvalLevel: "declined", approvedAt: null }, session);
    await audit(actor, "exit_approval.rejected", "LandlordApproval", a._id.toString(), { listingId: l._id.toString() }, session);
  });
  await notify({ userId: l.ownerId.toString(), type: "exit_approval", title: `Landlord declined: ${l.title}`, body: input.note, link: `/tenant/exit-connect/${l._id}`, relatedResourceId: l._id.toString(), dedupeKey: `exit-decided:${a._id}` });
  await notifyInterested(l, `rejected:${a._id}`, `Not available: ${l.title}`, "The landlord did not approve this listing, so it's no longer shown.");
  return { status: "landlord_rejected" as const };
}
