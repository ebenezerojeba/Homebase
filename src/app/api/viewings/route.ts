import { authed, parseJson } from "@/server/http";
import { bookInput, bookViewing, myViewings } from "@/server/services/viewings";

export const GET = authed({ roles: ["tenant", "landlord"] }, async ({ actor }) => ({ items: await myViewings(actor) }));
export const POST = authed({ roles: ["tenant"], rateLimit: { bucket: "viewing-book", limit: 30, windowSeconds: 86400 } }, async ({ req, actor }) => {
  const b = await bookViewing(actor, await parseJson(req, bookInput));
  return { bookingId: b._id.toString(), status: b.status };
});
