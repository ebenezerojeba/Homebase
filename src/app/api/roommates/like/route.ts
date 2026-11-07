import { z } from "zod";
import { objectId } from "@/lib/validation";
import { authed, parseJson } from "@/server/http";
import { likeProfile } from "@/server/services/roommates";

export const POST = authed({ roles: ["tenant"] }, async ({ req, actor }) => {
  const i = await parseJson(req, z.object({ toUserId: objectId, like: z.boolean() }));
  return likeProfile(actor, i.toUserId, i.like);
});
