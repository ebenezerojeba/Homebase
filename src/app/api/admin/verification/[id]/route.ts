import { authed, parseJson } from "@/server/http";
import { decideVerification, decisionInput } from "@/server/services/trust";

export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => decideVerification(actor, params.id, await parseJson(req, decisionInput)));
