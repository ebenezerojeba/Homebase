import { authed, parseJson } from "@/server/http";
import { createGroup, groupInput, myGroups } from "@/server/services/roommates";

export const GET = authed({ roles: ["tenant"] }, async ({ actor }) => ({ items: await myGroups(actor) }));
export const POST = authed({ roles: ["tenant"] }, async ({ req, actor }) => {
  const g = await createGroup(actor, await parseJson(req, groupInput));
  return { groupId: g._id.toString() };
});
