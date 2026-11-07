import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { decideRoomApplication } from "@/server/services/roommates";

export const POST = authed<{ id: string }>({ roles: ["tenant"] }, async ({ req, actor, params }) =>
  decideRoomApplication(actor, params.id, (await parseJson(req, z.object({ action: z.enum(["accept", "decline", "withdraw"]) }))).action),
);
