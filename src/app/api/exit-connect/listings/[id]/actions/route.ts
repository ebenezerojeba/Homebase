import { authed, parseJson } from "@/server/http";
import { exitActionInput, setExitState } from "@/server/services/exit-listings";

/** Pause, resume, open, renew, withdraw (owner); release, mark occupied, take back approval (landlord). */
export const POST = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, params, actor }) => setExitState(actor, params.id, await parseJson(req, exitActionInput)));
