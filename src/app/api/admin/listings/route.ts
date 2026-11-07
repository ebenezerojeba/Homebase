import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { listingInput } from "@/server/services/listings";
import { adminCreateInput, adminCreateListing } from "@/server/services/listing-admin";

/** Admin entry of a genuine listing collected from a landlord (created as that landlord's draft). */
export const POST = authed({ roles: ["admin"] }, async ({ req, actor }) => {
  const body = await parseJson(req, z.object({ meta: adminCreateInput, listing: listingInput }));
  const l = await adminCreateListing(actor, body.meta, body.listing);
  return { listingId: l._id.toString() };
});
