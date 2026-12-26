import { authed, parseQuery } from "@/server/http";
import { adminExitQuery, adminListExit } from "@/server/services/exit-admin";

export const GET = authed({ roles: ["admin"] }, async ({ req, actor }) => adminListExit(actor, parseQuery(req, adminExitQuery)));
