import { authed, parseJson } from "@/server/http";
import { addCommunityNote, communityNoteInput } from "@/server/services/discovery";

export const POST = authed({ roles: ["tenant", "landlord"] }, async ({ req, actor }) => {
  await addCommunityNote(actor, await parseJson(req, communityNoteInput));
  return { ok: true };
});
