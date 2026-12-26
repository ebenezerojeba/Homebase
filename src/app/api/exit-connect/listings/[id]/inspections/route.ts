import { authed, parseJson } from "@/server/http";
import { exitInspectionInput, requestInspection } from "@/server/services/exit-inspections";

export const POST = authed<{ id: string }>({ roles: ["tenant"], requireVerifiedEmail: true }, async ({ req, params, actor }) => requestInspection(actor, params.id, await parseJson(req, exitInspectionInput)));
