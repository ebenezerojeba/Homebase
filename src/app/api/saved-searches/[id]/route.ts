import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { deleteSavedSearch } from "@/server/services/discovery";

export const DELETE = authed<{ id: string }>({}, async ({ actor, params }) => {
  await deleteSavedSearch(actor, params.id);
  return { ok: true };
});
export const PATCH = authed<{ id: string }>({}, async ({ req, actor, params }) => {
  await deleteSavedSearch(actor, params.id, (await parseJson(req, z.object({ alerts: z.boolean() }))).alerts);
  return { ok: true };
});
