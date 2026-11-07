import { authed, parseJson } from "@/server/http";
import { commuteProfileSchema, getCommuteProfile, putCommuteProfile } from "@/server/services/commute";

export const dynamic = "force-dynamic";

/** The only endpoint that ever returns monthly income — to its owner. */
export const GET = authed({}, async ({ actor }) => ({ profile: await getCommuteProfile(actor) }));
export const PUT = authed({}, async ({ req, actor }) => ({ profile: await putCommuteProfile(actor, await parseJson(req, commuteProfileSchema)) }));
