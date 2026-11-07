import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { confirmListing, listingInput, mediaInput, setListingMedia, setListingState, submitListing, submitSchema, updateListing } from "@/server/services/listings";

export const PUT = authed<{ id: string }>({ roles: ["landlord"] }, async ({ req, actor, params }) => updateListing(actor, params.id, await parseJson(req, listingInput)));

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit") }).merge(submitSchema),
  z.object({ action: z.enum(["pause", "mark_let", "remove"]) }),
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("media") }).merge(mediaInput),
]);

export const POST = authed<{ id: string }>({ roles: ["landlord"] }, async ({ req, actor, params }) => {
  const input = await parseJson(req, actionSchema);
  if (input.action === "submit") return submitListing(actor, params.id);
  if (input.action === "confirm") return confirmListing(actor, params.id);
  if (input.action === "media") {
    await setListingMedia(actor, params.id, input);
    return { ok: true };
  }
  return setListingState(actor, params.id, input.action);
});
