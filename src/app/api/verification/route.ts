import { authed, parseJson } from "@/server/http";
import { myVerification, submitVerification, verificationInput } from "@/server/services/trust";

export const GET = authed({ roles: ["landlord", "tenant"] }, async ({ actor }) => myVerification(actor));
export const POST = authed({ roles: ["landlord", "tenant"], rateLimit: { bucket: "verification", limit: 10, windowSeconds: 86400 } }, async ({ req, actor }) => {
  const r = await submitVerification(actor, await parseJson(req, verificationInput));
  return { requestId: r._id.toString() };
});
