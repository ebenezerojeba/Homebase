import { authed, parseJson } from "@/server/http";
import { moderateListing, moderateListingInput } from "@/server/services/trust";

export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  await moderateListing(actor, params.id, await parseJson(req, moderateListingInput));
  return { ok: true };
});
