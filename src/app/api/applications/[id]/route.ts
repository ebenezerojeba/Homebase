import { authed, parseJson } from "@/server/http";
import { decideApplication, decideApplicationInput } from "@/server/services/viewings";

export const POST = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, actor, params }) => decideApplication(actor, params.id, await parseJson(req, decideApplicationInput)));
