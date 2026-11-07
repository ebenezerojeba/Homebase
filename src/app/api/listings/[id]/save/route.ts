import { z } from "zod";
import { authed, parseJson } from "@/server/http";
import { toggleSave } from "@/server/services/listings";

export const POST = authed<{ id: string }>({ roles: ["tenant", "landlord"] }, async ({ req, actor, params }) => toggleSave(actor, params.id, (await parseJson(req, z.object({ save: z.boolean() }))).save));
