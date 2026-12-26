import { authed, parseJson } from "@/server/http";
import { moderateExit, moderateExitInput } from "@/server/services/exit-admin";

export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, params, actor }) => moderateExit(actor, params.id, await parseJson(req, moderateExitInput)));
