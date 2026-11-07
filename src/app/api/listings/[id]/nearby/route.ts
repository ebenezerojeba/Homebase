import { clientIp, open } from "@/server/http";
import { nearbyPlaces } from "@/server/services/discovery";

export const dynamic = "force-dynamic";
export const GET = open<{ id: string }>({ rateLimit: { bucket: "nearby", limit: 60, windowSeconds: 600 } }, async ({ req, params }) => nearbyPlaces(params.id, clientIp(req)));
