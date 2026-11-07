import { authed, parseJson } from "@/server/http";
import { updateBooking, updateBookingInput } from "@/server/services/viewings";

export const POST = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, actor, params }) => updateBooking(actor, params.id, await parseJson(req, updateBookingInput)));
