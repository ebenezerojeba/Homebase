import "server-only";
import { LAUNCH_STATES } from "@/lib/launch";
import type { Actor } from "@/server/auth/actor";
import { connectDb } from "@/server/db";
import { CommuteZone, CommuteWorkplace, Institution, UserCommuteProfile } from "@/server/models";

export type RawParams = Record<string, string | string[] | undefined>;

/**
 * Flattens Next.js searchParams into single strings. Repeated `facility` checkboxes (from the
 * no-JS filter form) are merged into the comma-separated `facilities` value the search API expects.
 * Empty values are dropped so blank form fields don't trip validation.
 */
export function flattenParams(raw: RawParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === "facility" || k === "income" || k === "monthlyIncomeNaira") continue; // income is never accepted from the URL
    const val = Array.isArray(v) ? v[v.length - 1] : v;
    if (val != null && val !== "") out[k] = val;
  }
  const picked = raw.facility == null ? [] : Array.isArray(raw.facility) ? raw.facility : [raw.facility];
  const merged = new Set([...(out.facilities ? out.facilities.split(",") : []), ...picked].filter(Boolean));
  if (merged.size) out.facilities = [...merged].join(",");
  else delete out.facilities;
  return out;
}

export function toQueryString(params: Record<string, string>, override: Record<string, string | null> = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...override })) if (v != null && v !== "") sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Dropdown data for the search filters. Never includes income — only whether one is saved. */
export async function filterOptions(actor: Actor | null) {
  await connectDb();
  const { neighbourhoodsByLga } = await import("./locations");
  const [zones, workplaces, institutions, profile, byLga] = await Promise.all([
    CommuteZone.find({}).sort({ name: 1 }).select("name").lean(),
    CommuteWorkplace.find({}).sort({ promoted: -1, name: 1 }).select("name zoneId").lean(),
    Institution.find({ state: { $in: LAUNCH_STATES } }).sort({ shortName: 1 }).select("slug name shortName city state").lean(),
    actor ? UserCommuteProfile.findOne({ userId: actor.userId }).select("+monthlyIncomeNaira workplaceZoneId").lean() : null,
    neighbourhoodsByLga(),
  ]);
  return {
    zones: zones.map((z) => ({ id: z._id.toString(), name: z.name })),
    workplaces: workplaces.map((w) => ({ id: w._id.toString(), name: w.name, zoneId: w.zoneId.toString() })),
    institutions: institutions.map((i) => ({ slug: i.slug, name: i.name, shortName: i.shortName, city: i.city, state: i.state })),
    signedIn: Boolean(actor),
    hasIncome: Boolean(profile?.monthlyIncomeNaira),
    savedWorkplaceZoneId: profile?.workplaceZoneId?.toString() ?? null,
    neighbourhoods: [...new Set(Object.values(byLga).flat())].sort(),
  };
}
