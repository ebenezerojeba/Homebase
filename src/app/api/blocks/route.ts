import { z } from "zod";
import { objectId } from "@/lib/validation";
import { authed, parseJson } from "@/server/http";
import { blockUser, listBlocked } from "@/server/services/trust";

export const GET = authed({}, async ({ actor }) => ({ items: await listBlocked(actor) }));
export const POST = authed({ roles: ["landlord", "tenant"] }, async ({ req, actor }) => {
  const input = await parseJson(req, z.object({ userId: objectId, block: z.boolean() }));
  return blockUser(actor, input.userId, input.block);
});
