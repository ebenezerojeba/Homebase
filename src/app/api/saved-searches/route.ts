import { authed, parseJson } from "@/server/http";
import { listSavedSearches, savedSearchInput, saveSearch } from "@/server/services/discovery";

export const GET = authed({}, async ({ actor }) => ({ items: await listSavedSearches(actor) }));
export const POST = authed({ roles: ["tenant", "landlord"] }, async ({ req, actor }) => {
  const s = await saveSearch(actor, await parseJson(req, savedSearchInput));
  return { savedSearchId: s._id.toString() };
});
