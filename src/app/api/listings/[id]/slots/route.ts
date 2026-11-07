import { open, authed, parseJson } from "@/server/http";
import { addSlots, availableSlots, slotsInput } from "@/server/services/viewings";

export const dynamic = "force-dynamic";
export const GET = open<{ id: string }>({ rateLimit: { bucket: "slots", limit: 120, windowSeconds: 600 } }, async ({ params }) => ({ items: await availableSlots(params.id) }));
export const POST = authed<{ id: string }>({ roles: ["landlord"] }, async ({ req, actor, params }) => addSlots(actor, params.id, await parseJson(req, slotsInput)));
