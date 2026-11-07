import { open, parseQuery } from "@/server/http";
import { fareQuery, getFare } from "@/server/services/commute";

export const GET = open({ rateLimit: { bucket: "commute-fare", limit: 60, windowSeconds: 600 } }, async ({ req }) => ({ items: await getFare(parseQuery(req, fareQuery)) }));
