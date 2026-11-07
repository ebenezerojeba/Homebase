import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { cancelRequest, respondToRequest } from "@/server/services/roommates";

export const POST = authed<{ id: string }>({ roles: ["tenant"] }, async ({ req, actor, params }) => {
  const { action } = await parseJson(req, z.object({ action: z.enum(["accept", "decline", "cancel"]) }));
  if (action === "cancel") {
    await cancelRequest(actor, params.id);
    return { status: "cancelled" };
  }
  return respondToRequest(actor, params.id, action === "accept");
});
