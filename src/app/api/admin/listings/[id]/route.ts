import { z } from "zod";
import { LISTING_CHECKS } from "@/lib/marketplace";
import { authed, parseJson } from "@/server/http";
import { listingInput, mediaInput } from "@/server/services/listings";
import { adminSetListingMedia, adminUpdateListing, checkInput, recordListingCheck, revokeListingCheck } from "@/server/services/listing-admin";
import { moderateListing, moderateListingInput } from "@/server/services/trust";

const actionSchema = z.union([
  moderateListingInput,
  z.object({ action: z.literal("check"), check: z.enum(LISTING_CHECKS) }).merge(checkInput),
  z.object({ action: z.literal("revoke_check"), check: z.enum(LISTING_CHECKS), note: z.string().trim().min(5, "Say why").max(500) }),
  z.object({ action: z.literal("media") }).merge(mediaInput),
]);

/** Moderation, verification checks and photo management for one listing. */
export const POST = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  const input = await parseJson(req, actionSchema);
  if (input.action === "check") return recordListingCheck(actor, params.id, input.check, input);
  if (input.action === "revoke_check") return revokeListingCheck(actor, params.id, input.check, input.note);
  if (input.action === "media") {
    await adminSetListingMedia(actor, params.id, input);
    return { ok: true };
  }
  await moderateListing(actor, params.id, input);
  return { ok: true };
});

/** Admin edit of the listing content. A note explaining the change is required and sent to the landlord. */
export const PUT = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  const body = await parseJson(req, z.object({ listing: listingInput, note: z.string().trim().max(1000) }));
  return adminUpdateListing(actor, params.id, body.listing, body.note);
});
