import { authed, parseJson } from "@/server/http";
import { neighbourhoodInput, updateNeighbourhood } from "@/server/services/locations";

export const PUT = authed<{ id: string }>({ roles: ["admin"] }, async ({ req, actor, params }) => {
  await updateNeighbourhood(actor, params.id, await parseJson(req, neighbourhoodInput));
  return { ok: true };
});
