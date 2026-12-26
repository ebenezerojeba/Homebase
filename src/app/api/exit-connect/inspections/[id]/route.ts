import { authed, parseJson } from "@/server/http";
import { exitInspectionActionInput, updateInspection } from "@/server/services/exit-inspections";

export const PATCH = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, params, actor }) => updateInspection(actor, params.id, await parseJson(req, exitInspectionActionInput)));
