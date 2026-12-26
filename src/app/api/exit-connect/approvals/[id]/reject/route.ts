import { RULES } from "@/server/auth/rate-limit";
import { authed, parseJson } from "@/server/http";
import { rejectInput, rejectListing } from "@/server/services/exit-approvals";

export const POST = authed<{ id: string }>({ roles: ["landlord"], requireVerifiedEmail: true, rateLimit: RULES.inviteAccept }, async ({ req, params, actor }) => rejectListing(actor, params.id, await parseJson(req, rejectInput)));
