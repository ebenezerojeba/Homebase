import { authed, parseJson } from "@/server/http";
import { applicationInput, applyForListing } from "@/server/services/viewings";

export const POST = authed({ roles: ["tenant"], rateLimit: { bucket: "applications", limit: 20, windowSeconds: 86400 } }, async ({ req, actor }) => {
  const a = await applyForListing(actor, await parseJson(req, applicationInput));
  return { applicationId: a._id.toString() };
});
