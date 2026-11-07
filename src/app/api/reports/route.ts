import { authed, parseJson } from "@/server/http";
import { reportInput, submitReport } from "@/server/services/trust";

export const POST = authed({ roles: ["landlord", "tenant"] }, async ({ req, actor }) => submitReport(actor, await parseJson(req, reportInput)));
