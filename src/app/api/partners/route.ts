import { authed, parseJson } from "@/server/http";
import { applyForPartner, partnerApplyInput } from "@/server/services/partners";

export const POST = authed({ roles: ["landlord"] }, async ({ req, actor }) => {
  await applyForPartner(actor, await parseJson(req, partnerApplyInput));
  return { ok: true };
});
