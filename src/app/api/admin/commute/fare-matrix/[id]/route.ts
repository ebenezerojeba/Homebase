import { authed, parseJson } from "@/server/http";
import { adminUpsertFare, fareInput } from "@/server/services/commute";

/** Audit-logged with before/after values; recomputes the affected search cache rows. */
export const PUT = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => adminUpsertFare(actor, params.id, await parseJson(req, fareInput)));
