import { authed, open, parseJson, parseQuery } from "@/server/http";
import { createExitListing, exitListingInput, exitSearchQuery, searchExit } from "@/server/services/exit-listings";

/** Public discovery: tenants' upcoming vacancies and rooms, plus landlords' own listings. */
export const GET = open({ rateLimit: { bucket: "exit-search", limit: 240, windowSeconds: 600 } }, async ({ req }) => searchExit(parseQuery(req, exitSearchQuery)));
export const POST = authed({ roles: ["tenant", "landlord"], requireVerifiedEmail: true }, async ({ req, actor }) => {
  const l = await createExitListing(actor, await parseJson(req, exitListingInput));
  return { listingId: l._id.toString(), status: l.status };
});
