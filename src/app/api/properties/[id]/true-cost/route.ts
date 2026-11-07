import { open, parseJson } from "@/server/http";
import { trueCostBody, trueCostForListing } from "@/server/services/commute";

/** Income (optional) is accepted in the body only, used server-side, and never returned or logged. */
export const POST = open<{ id: string }>({ rateLimit: { bucket: "true-cost", limit: 120, windowSeconds: 600 } }, async ({ req, actor, params }) =>
  trueCostForListing(actor, params.id, await parseJson(req, trueCostBody)),
);
