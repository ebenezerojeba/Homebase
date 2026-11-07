import { authed, parseJson } from "@/server/http";
import { getMyRoommateProfile, roommateProfileInput, upsertRoommateProfile } from "@/server/services/roommates";

export const GET = authed({ roles: ["tenant"] }, async ({ actor }) => ({ profile: await getMyRoommateProfile(actor) }));
export const PUT = authed({ roles: ["tenant"] }, async ({ req, actor }) => {
  await upsertRoommateProfile(actor, await parseJson(req, roommateProfileInput));
  return { ok: true };
});
