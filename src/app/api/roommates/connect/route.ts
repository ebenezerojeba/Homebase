import { authed, parseJson } from "@/server/http";
import { connectInput, sendConnectionRequest } from "@/server/services/roommates";

export const POST = authed({ roles: ["tenant"] }, async ({ req, actor }) => sendConnectionRequest(actor, await parseJson(req, connectInput)));
