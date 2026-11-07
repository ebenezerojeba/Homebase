import { open } from "@/server/http";
import { listZones } from "@/server/services/commute";

export const GET = open({ rateLimit: { bucket: "commute-public", limit: 120, windowSeconds: 600 } }, async () => ({ items: await listZones() }));
