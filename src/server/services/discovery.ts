import "server-only";
import { z } from "zod";
import { errors } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { haversineM } from "@/lib/marketplace";
import { requiredText, shortText } from "@/lib/validation";
import { connectDb } from "@/server/db";
import { CommunityNote, Listing, NeighbourhoodCache, SavedSearch } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { rateLimit } from "@/server/auth/rate-limit";
import { assertId } from "./access";
import { searchListings, searchQuery } from "./listings";
import { notify } from "./notifications";

/* ============================== Saved searches & alerts ============================== */

const PRIVATE_KEYS = new Set(["income", "monthly_income", "page", "page_size"]);

export const savedSearchInput = z.object({ name: requiredText(80), query: z.record(z.string(), z.string().max(400)), alerts: z.boolean().default(true) });

export async function saveSearch(actor: Actor, input: z.infer<typeof savedSearchInput>) {
  await connectDb();
  const clean = Object.fromEntries(Object.entries(input.query).filter(([k2, v]) => v && !PRIVATE_KEYS.has(k2)));
  searchQuery.parse(clean); // must be a valid search
  if ((await SavedSearch.countDocuments({ userId: actor.userId })) >= 20) throw errors.conflict("You can keep up to 20 saved searches");
  const s = await SavedSearch.create({ userId: actor.userId, name: input.name, query: clean, alerts: input.alerts, lastCheckedAt: new Date() });
  return s.toObject();
}

export async function listSavedSearches(actor: Actor) {
  await connectDb();
  return SavedSearch.find({ userId: actor.userId }).sort({ createdAt: -1 }).lean();
}

export async function deleteSavedSearch(actor: Actor, id: string, alertsOnly?: boolean) {
  await connectDb();
  if (alertsOnly !== undefined) {
    await SavedSearch.updateOne({ _id: assertId(id), userId: actor.userId }, { $set: { alerts: alertsOnly } });
    return;
  }
  await SavedSearch.deleteOne({ _id: assertId(id), userId: actor.userId });
}

/** Daily job: notify about new listings matching saved searches (deduplicated per search+listing). */
export async function runSavedSearchAlerts(now = new Date()) {
  await connectDb();
  const searches = await SavedSearch.find({ alerts: true }).sort({ lastCheckedAt: 1 }).limit(500).lean();
  let sent = 0;
  for (const s of searches) {
    const parsed = searchQuery.safeParse({ ...s.query, sort: "newest", page_size: "10" });
    if (!parsed.success) continue;
    const res = await searchListings(parsed.data, null);
    const fresh = res.items.filter((i) => i.publishedAt && new Date(i.publishedAt) > s.lastCheckedAt);
    if (fresh.length) {
      const ok = await notify({
        userId: s.userId.toString(),
        type: "saved_search_match",
        title: `${fresh.length} new home${fresh.length === 1 ? "" : "s"} for "${s.name}"`,
        body: fresh.slice(0, 3).map((f) => `${f.title} — ${f.location.neighbourhood}`).join(" · "),
        link: `/homes?${new URLSearchParams(s.query as Record<string, string>).toString()}`,
        dedupeKey: `saved_search:${s._id}:${fresh.map((f) => f.id).sort().join(",")}`.slice(0, 500),
      });
      if (ok) sent++;
    }
    await SavedSearch.updateOne({ _id: s._id }, { $set: { lastCheckedAt: now } });
  }
  return { searches: searches.length, sent };
}

/* ============================== Neighbourhood (OpenStreetMap) ============================== */

const OVERPASS = "https://overpass-api.de/api/interpreter";
const CATEGORY_OF: [string, string, string][] = [
  ["amenity", "university", "Universities"],
  ["amenity", "college", "Universities"],
  ["amenity", "school", "Schools"],
  ["amenity", "hospital", "Hospitals & clinics"],
  ["amenity", "clinic", "Hospitals & clinics"],
  ["amenity", "marketplace", "Markets"],
  ["shop", "mall", "Shopping"],
  ["shop", "supermarket", "Shopping"],
  ["highway", "bus_stop", "Bus stops"],
  ["amenity", "bus_station", "Transport"],
  ["public_transport", "station", "Transport"],
  ["amenity", "police", "Police"],
  ["amenity", "bank", "Banks"],
];

/**
 * Nearby places from OpenStreetMap (community-mapped, labelled as such). Cached per ~100 m cell for
 * 30 days, so each area is fetched at most monthly. Returns [] on failure rather than inventing data.
 */
export async function nearbyPlaces(listingId: string, ip: string) {
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(listingId), status: { $in: ["published", "let", "paused"] } }).select("location").lean();
  const coords = l?.location?.coordinates;
  if (!coords) return { available: false as const, places: [] };
  const lat = Math.round(coords[1] * 1000) / 1000;
  const lng = Math.round(coords[0] * 1000) / 1000;
  const key = `${lat},${lng}`;
  const cached = await NeighbourhoodCache.findOne({ key }).lean();
  if (cached) return { available: true as const, places: cached.places, fetchedAt: cached.fetchedAt };
  await rateLimit({ bucket: "overpass", limit: 30, windowSeconds: 3600 }, ip);
  const radius = 2500;
  const filters = CATEGORY_OF.map(([k, v]) => `nwr["${k}"="${v}"](around:${radius},${lat},${lng});`).join("");
  try {
    const res = await fetch(OVERPASS, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Homebase/1.0 (neighbourhood lookup)" },
      body: `data=${encodeURIComponent(`[out:json][timeout:15];(${filters});out center 200;`)}`,
      signal: AbortSignal.timeout(18_000),
    });
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const data = (await res.json()) as { elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };
    const places = data.elements
      .map((e) => {
        const p = e.center ?? (e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon } : null);
        const tags = e.tags ?? {};
        const cat = CATEGORY_OF.find(([k, v]) => tags[k] === v)?.[2];
        if (!p || !cat) return null;
        const name = tags.name ?? (cat === "Bus stops" ? "Bus stop" : null);
        if (!name) return null;
        return { name: name.slice(0, 80), category: cat, lat: p.lat, lng: p.lon, distanceM: haversineM({ lat, lng }, { lat: p.lat, lng: p.lon }) };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.distanceM - b.distanceM);
    // Keep the closest few per category.
    const per = new Map<string, number>();
    const trimmed = places.filter((p) => {
      const n = per.get(p.category) ?? 0;
      per.set(p.category, n + 1);
      return n < 4;
    });
    await NeighbourhoodCache.updateOne({ key }, { $set: { places: trimmed, fetchedAt: new Date() } }, { upsert: true });
    return { available: true as const, places: trimmed, fetchedAt: new Date() };
  } catch (e) {
    logger.warn("overpass_failed", { error: e });
    return { available: false as const, places: [] };
  }
}

export const communityNoteInput = z.object({
  city: requiredText(80),
  neighbourhood: requiredText(80),
  topic: z.enum(["electricity", "water", "roads", "security", "flooding", "transport", "other"]),
  body: shortText(500).pipe(z.string().min(10, "Share a little more detail")),
});

/** One note per person per area per topic (edits replace it). Always shown as an unverified community report. */
export async function addCommunityNote(actor: Actor, input: z.infer<typeof communityNoteInput>) {
  if (!actor.emailVerified) throw errors.forbidden("Verify your email address to share area notes");
  await connectDb();
  await rateLimit({ bucket: "community-notes", limit: 10, windowSeconds: 86400 }, actor.userId);
  await CommunityNote.updateOne(
    { authorId: actor.userId, city: input.city, neighbourhood: input.neighbourhood, topic: input.topic },
    { $set: { body: input.body, status: "visible" }, $setOnInsert: { authorId: actor.userId } },
    { upsert: true },
  );
}

export async function communityNotes(city: string, neighbourhood: string) {
  await connectDb();
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return CommunityNote.find({ city: { $regex: `^${esc(city)}$`, $options: "i" }, neighbourhood: { $regex: `^${esc(neighbourhood)}$`, $options: "i" }, status: "visible" })
    .sort({ createdAt: -1 })
    .limit(20)
    .select("topic body createdAt")
    .lean();
}
