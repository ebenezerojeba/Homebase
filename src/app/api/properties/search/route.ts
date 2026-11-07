import { RULES } from "@/server/auth/rate-limit";
import { open, parseQuery } from "@/server/http";
import { searchListings, searchQuery } from "@/server/services/listings";

export const dynamic = "force-dynamic";

/** Marketplace search (public). Commute filters are additive; income is never accepted here. */
export const GET = open({ rateLimit: { ...RULES.mutation, bucket: "search", limit: 240 } }, async ({ req, actor }) => searchListings(parseQuery(req, searchQuery), actor));
