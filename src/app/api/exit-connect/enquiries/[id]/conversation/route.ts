import { authed } from "@/server/http";
import { messageApplicant } from "@/server/services/exit-enquiries";

/** A landlord opens a chat with someone who asked to be considered. */
export const POST = authed<{ id: string }>({ roles: ["landlord"] }, async ({ params, actor }) => messageApplicant(actor, params.id));
