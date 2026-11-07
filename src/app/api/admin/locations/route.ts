import { authed, parseJson } from "@/server/http";
import { addNeighbourhood, neighbourhoodInput } from "@/server/services/locations";

export const POST = authed({ roles: ["admin"] }, async ({ req, actor }) => {
  const n = await addNeighbourhood(actor, await parseJson(req, neighbourhoodInput));
  return { id: n._id.toString() };
});
