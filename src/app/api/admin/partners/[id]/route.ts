import { authed, parseJson } from "@/server/http";
import { decidePartner, partnerDecisionInput } from "@/server/services/partners";

export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  await decidePartner(actor, params.id, await parseJson(req, partnerDecisionInput));
  return { ok: true };
});
