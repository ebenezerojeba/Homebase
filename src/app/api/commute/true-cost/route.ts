import { open, parseJson } from "@/server/http";
import { manualTrueCost, manualTrueCostSchema } from "@/server/services/commute";

/** Standalone calculator (no account needed). Income stays in the request body. */
export const POST = open({ rateLimit: { bucket: "true-cost", limit: 120, windowSeconds: 600 } }, async ({ req, actor }) => manualTrueCost(actor, await parseJson(req, manualTrueCostSchema)));
