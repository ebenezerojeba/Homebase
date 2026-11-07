import "server-only";
import { z } from "zod";
import { errors, isDuplicateKeyError } from "@/lib/errors";
import { LAGOS_LGAS, LAGOS_NEIGHBOURHOODS, slugify } from "@/lib/lagos";
import { requiredText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { Neighbourhood } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { assertId } from "./access";
import { audit } from "./audit";
import { requirePermission } from "./commute";

/**
 * Active neighbourhoods grouped by LGA, in admin-chosen order. Falls back to the starter list when the
 * database hasn't been seeded yet, so forms always work.
 */
export async function neighbourhoodsByLga(state = "Lagos"): Promise<Record<string, string[]>> {
  await connectDb();
  const rows = await Neighbourhood.find({ state, active: true }).sort({ lga: 1, sortOrder: 1, name: 1 }).select("lga name").lean();
  if (!rows.length && state === "Lagos") return { ...LAGOS_NEIGHBOURHOODS };
  const out: Record<string, string[]> = Object.fromEntries(LAGOS_LGAS.map((l) => [l, [] as string[]]));
  for (const r of rows) (out[r.lga] ??= []).push(r.name);
  return out;
}

/** Idempotent: adds missing starter neighbourhoods, never renames, reorders or re-activates admin edits. */
export async function seedNeighbourhoods() {
  await connectDb();
  let added = 0;
  for (const lga of LAGOS_LGAS) {
    for (const [i, name] of LAGOS_NEIGHBOURHOODS[lga].entries()) {
      const r = await Neighbourhood.updateOne({ state: "Lagos", lga, slug: slugify(name) }, { $setOnInsert: { name, active: true, sortOrder: (i + 1) * 10 } }, { upsert: true });
      added += r.upsertedCount;
    }
  }
  return { added };
}

export async function adminListNeighbourhoods(actor: Actor) {
  requirePermission(actor, "moderation");
  await connectDb();
  return Neighbourhood.find({ state: "Lagos" }).sort({ lga: 1, sortOrder: 1, name: 1 }).lean();
}

export const neighbourhoodInput = z.object({
  lga: z.enum(LAGOS_LGAS),
  name: requiredText(80, "Enter the neighbourhood name"),
  sortOrder: z.number().int().min(0).max(10_000).default(100),
  active: z.boolean().default(true),
});

export async function addNeighbourhood(actor: Actor, input: z.infer<typeof neighbourhoodInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  try {
    const n = await Neighbourhood.create({ state: "Lagos", lga: input.lga, name: input.name, slug: slugify(input.name), sortOrder: input.sortOrder, active: input.active });
    await audit(actor, "admin.neighbourhood_added", "Neighbourhood", n._id.toString(), { lga: input.lga, name: input.name });
    return n.toObject();
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict(`${input.name} is already listed under ${input.lga}`);
    throw e;
  }
}

/** Rename, move to another LGA, reorder or hide. Existing listings keep the text they were created with. */
export async function updateNeighbourhood(actor: Actor, id: string, input: z.infer<typeof neighbourhoodInput>) {
  requirePermission(actor, "moderation");
  await connectDb();
  const before = await Neighbourhood.findById(assertId(id)).lean();
  if (!before) throw errors.notFound("Neighbourhood not found");
  try {
    await Neighbourhood.updateOne({ _id: before._id }, { $set: { lga: input.lga, name: input.name, slug: slugify(input.name), sortOrder: input.sortOrder, active: input.active } });
  } catch (e) {
    if (isDuplicateKeyError(e)) throw errors.conflict(`${input.name} is already listed under ${input.lga}`);
    throw e;
  }
  await audit(actor, "admin.neighbourhood_updated", "Neighbourhood", before._id.toString(), {
    before: { lga: before.lga, name: before.name, sortOrder: before.sortOrder, active: before.active },
    after: { lga: input.lga, name: input.name, sortOrder: input.sortOrder, active: input.active },
  });
}
