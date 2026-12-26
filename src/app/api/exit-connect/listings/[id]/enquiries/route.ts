import { RULES } from "@/server/auth/rate-limit";
import { authed, parseJson } from "@/server/http";
import { createExitEnquiry, exitEnquiryInput } from "@/server/services/exit-enquiries";

export const POST = authed<{ id: string }>({ roles: ["tenant"], requireVerifiedEmail: true, rateLimit: RULES.message }, async ({ req, params, actor }) => createExitEnquiry(actor, params.id, await parseJson(req, exitEnquiryInput)));
