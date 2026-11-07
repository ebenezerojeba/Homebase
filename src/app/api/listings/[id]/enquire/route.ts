import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { startListingEnquiry } from "@/server/services/messaging";

export const POST = authed<{ id: string }>({ roles: ["tenant"], rateLimit: { bucket: "enquiry", limit: 40, windowSeconds: 3600 } }, async ({ req, actor, params }) =>
  startListingEnquiry(actor, params.id, (await parseJson(req, z.object({ message: z.string().trim().min(2, "Write a message").max(2000) }))).message),
);
