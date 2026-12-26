import { authed, parseJson } from "@/server/http";
import { reportInput, submitReport } from "@/server/services/trust";

/** Same report queue as the rest of Homebase. */
export const POST = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, params, actor }) => {
  const body = await parseJson(req, reportInput.pick({ reason: true, details: true }));
  return submitReport(actor, reportInput.parse({ ...body, targetType: "exit_listing", targetId: params.id }));
});
