import { authed, open, parseJson, parseQuery } from "@/server/http";
import { createRoomShare, roomSearchQuery, roomShareInput, searchRoomShares } from "@/server/services/roommates";

export const dynamic = "force-dynamic";
export const GET = open({ rateLimit: { bucket: "room-search", limit: 240, windowSeconds: 600 } }, async ({ req }) => searchRoomShares(parseQuery(req, roomSearchQuery)));
export const POST = authed({ roles: ["tenant"] }, async ({ req, actor }) => {
  const r = await createRoomShare(actor, await parseJson(req, roomShareInput));
  return { roomShareId: r._id.toString() };
});
