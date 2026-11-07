import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { roomShareInput, setRoomShareStatus, updateRoomShare } from "@/server/services/roommates";

export const PUT = authed<{ id: string }>({ roles: ["tenant"] }, async ({ req, actor, params }) => {
  await updateRoomShare(actor, params.id, await parseJson(req, roomShareInput));
  return { ok: true };
});
export const POST = authed<{ id: string }>({ roles: ["tenant"] }, async ({ req, actor, params }) => {
  const { status } = await parseJson(req, z.object({ status: z.enum(["published", "paused", "filled", "removed"]) }));
  await setRoomShareStatus(actor, params.id, status);
  return { status };
});
