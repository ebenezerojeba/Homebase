import { authed, parseJson } from "@/server/http";
import { createListing, listingInput, listMyListings } from "@/server/services/listings";

export const GET = authed({ roles: ["landlord"] }, async ({ actor }) => ({ items: await listMyListings(actor) }));
export const POST = authed({ roles: ["landlord"] }, async ({ req, actor }) => {
  const l = await createListing(actor, await parseJson(req, listingInput));
  return { listingId: l._id.toString() };
});
