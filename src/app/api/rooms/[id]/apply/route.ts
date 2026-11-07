import { authed, parseJson } from "@/server/http";
import { applyForRoom, roomApplyInput } from "@/server/services/roommates";

export const POST = authed<{ id: string }>({ roles: ["tenant"], rateLimit: { bucket: "room-apply", limit: 20, windowSeconds: 86400 } }, async ({ req, actor, params }) => {
  const a = await applyForRoom(actor, params.id, await parseJson(req, roomApplyInput));
  return { applicationId: a._id.toString() };
});
