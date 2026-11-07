import { authed, parseJson } from "@/server/http";
import { adminCreateZone, zoneInput } from "@/server/services/commute";

export const POST = authed({ roles: ["admin"] }, async ({ req, actor }) => adminCreateZone(actor, await parseJson(req, zoneInput)));
