import { authed, parseJson } from "@/server/http";
import { adminCreateWorkplace, workplaceInput } from "@/server/services/commute";

export const POST = authed({ roles: ["admin"] }, async ({ req, actor }) => adminCreateWorkplace(actor, await parseJson(req, workplaceInput)));
