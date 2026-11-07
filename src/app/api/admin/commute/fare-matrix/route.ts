import { authed, parseJson, parseQuery } from "@/server/http";
import { adminListFares, adminUpsertFare, fareFilter, fareInput } from "@/server/services/commute";

export const dynamic = "force-dynamic";
export const GET = authed({ roles: ["admin"] }, async ({ req, actor }) => adminListFares(actor, parseQuery(req, fareFilter)));
export const POST = authed({ roles: ["admin"] }, async ({ req, actor }) => adminUpsertFare(actor, null, await parseJson(req, fareInput)));
