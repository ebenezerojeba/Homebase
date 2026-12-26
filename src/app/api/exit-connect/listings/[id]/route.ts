import { authed, open, parseJson } from "@/server/http";
import { exitListingInput, getPublicExit, setExitState, updateExitListing } from "@/server/services/exit-listings";

type P = { id: string };
export const GET = open<P>({}, async ({ params, actor }) => getPublicExit(params.id, actor));
export const PATCH = authed<P>({ roles: ["tenant"] }, async ({ req, params, actor }) => updateExitListing(actor, params.id, await parseJson(req, exitListingInput)));
/** Withdraws the listing. The record is kept because approvals, enquiries and the audit log refer to it. */
export const DELETE = authed<P>({ roles: ["tenant"] }, async ({ params, actor }) => setExitState(actor, params.id, { action: "withdraw" }));
