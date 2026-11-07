import { open } from "@/server/http";
import { listWorkplaces } from "@/server/services/commute";

export const GET = open({ rateLimit: { bucket: "commute-public", limit: 120, windowSeconds: 600 } }, async () => ({ items: await listWorkplaces() }));
