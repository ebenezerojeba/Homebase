import "server-only";
import { z } from "zod";
import { errors } from "@/lib/errors";
import { requiredText, shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { PARTNER_KINDS, User } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { assertId } from "./access";
import { audit } from "./audit";
import { requirePermission } from "./commute";
import { notify } from "./notifications";

export const PARTNER_KIND_LABELS: Record<(typeof PARTNER_KINDS)[number], string> = {
  estate_owner: "Estate owner",
  developer: "Property developer",
  property_manager: "Property management company",
};

export const partnerApplyInput = z.object({
  kind: z.enum(PARTNER_KINDS),
  company: requiredText(120, "Enter the company or estate name"),
  registrationNumber: shortText(40).optional(),
  note: shortText(1000).optional(),
});

/** A landlord account asks to become a property partner (bulk import of its own inventory). */
export async function applyForPartner(actor: Actor, input: z.infer<typeof partnerApplyInput>) {
  if (actor.role !== "landlord") throw errors.forbidden("Only landlord accounts can become property partners");
  await connectDb();
  const u = await User.findById(actor.userId).select("partner").lean();
  if (u?.partner?.status === "approved") throw errors.conflict("You're already an approved partner");
  await User.updateOne(
    { _id: actor.userId },
    { $set: { partner: { kind: input.kind, company: input.company, registrationNumber: input.registrationNumber ?? null, note: input.note ?? null, status: "pending", requestedAt: new Date() } } },
  );
  await audit(actor, "partner.applied", "User", actor.userId, { kind: input.kind, company: input.company });
}

export async function myPartnerStatus(actor: Actor) {
  await connectDb();
  return (await User.findById(actor.userId).select("partner").lean())?.partner ?? null;
}

export async function isApprovedPartner(userId: string) {
  return Boolean(await User.exists({ _id: userId, role: "landlord", status: "active", "partner.status": "approved" }));
}

export async function partnerQueue(actor: Actor) {
  requirePermission(actor, "verification");
  await connectDb();
  return User.find({ "partner.status": { $in: ["pending", "approved", "rejected"] } })
    .sort({ "partner.status": 1, "partner.requestedAt": 1 })
    .limit(200)
    .select("name email phone partner identityVerifiedAt createdAt")
    .lean();
}

export const partnerDecisionInput = z.object({ decision: z.enum(["approved", "rejected"]), note: shortText(1000).optional() });

export async function decidePartner(actor: Actor, userId: string, input: z.infer<typeof partnerDecisionInput>) {
  requirePermission(actor, "verification");
  await connectDb();
  const u = await User.findOne({ _id: assertId(userId), role: "landlord", partner: { $ne: null } }).select("partner").lean();
  if (!u?.partner) throw errors.notFound("Partner application not found");
  if (input.decision === "rejected" && !input.note) throw errors.validation("Explain why", { note: ["Required"] });
  await User.updateOne(
    { _id: u._id },
    { $set: { "partner.status": input.decision, "partner.decidedAt": new Date(), "partner.decidedBy": actor.userId, "partner.decisionNote": input.note ?? null } },
  );
  await audit(actor, `admin.partner_${input.decision}`, "User", u._id.toString(), { company: u.partner.company, note: input.note ?? null });
  await notify({
    userId: u._id.toString(),
    type: "verification_update",
    title: input.decision === "approved" ? `${u.partner.company} is now a Homebase property partner` : "Partner application not approved",
    body: input.note ?? (input.decision === "approved" ? "You can now import your property inventory from a spreadsheet." : "See your partner page for details."),
    link: "/landlord/partner",
    dedupeKey: `partner:${u._id}:${input.decision}:${Date.now()}`,
  });
}
