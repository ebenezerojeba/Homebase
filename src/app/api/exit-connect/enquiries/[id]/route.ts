import { authed, parseJson } from "@/server/http";
import { exitEnquiryActionInput, updateExitEnquiry } from "@/server/services/exit-enquiries";

export const PATCH = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, params, actor }) => updateExitEnquiry(actor, params.id, await parseJson(req, exitEnquiryActionInput)));
