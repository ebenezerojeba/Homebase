import { authed } from "@/server/http";
import { cancelSlot } from "@/server/services/viewings";

export const DELETE = authed<{ id: string }>({ roles: ["landlord"] }, async ({ actor, params }) => {
  await cancelSlot(actor, params.id);
  return { ok: true };
});
