import { authed, parseJson } from "@/server/http";
import { requestApproval, requestApprovalInput } from "@/server/services/exit-approvals";

export const POST = authed<{ id: string }>({ roles: ["tenant"], requireVerifiedEmail: true }, async ({ req, params, actor }) => requestApproval(actor, params.id, await parseJson(req, requestApprovalInput)));
