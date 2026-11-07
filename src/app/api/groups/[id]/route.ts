import { z } from "zod";
import { objectId } from "@/lib/validation";
import { authed, parseJson } from "@/server/http";
import { inviteToGroup, leaveGroup, respondToGroupInvite, shareListingWithGroup } from "@/server/services/roommates";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), userId: objectId }),
  z.object({ action: z.enum(["accept", "decline", "leave"]) }),
  z.object({ action: z.literal("share"), listingId: objectId }),
]);

export const POST = authed<{ id: string }>({ roles: ["tenant"] }, async ({ req, actor, params }) => {
  const i = await parseJson(req, schema);
  if (i.action === "invite") await inviteToGroup(actor, params.id, i.userId);
  else if (i.action === "share") await shareListingWithGroup(actor, params.id, i.listingId);
  else if (i.action === "leave") await leaveGroup(actor, params.id);
  else await respondToGroupInvite(actor, params.id, i.action === "accept");
  return { ok: true };
});
