import { authed, parseJson } from "@/server/http";
import { resolveReport, resolveReportInput } from "@/server/services/trust";

export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  await resolveReport(actor, params.id, await parseJson(req, resolveReportInput));
  return { ok: true };
});
