import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { toISODate } from "@/lib/dates";
import { errors } from "@/lib/errors";
import { haversineM } from "@/lib/marketplace";
import { computeTrueCost, isStale, monthlyCommute, pickFare, type TrueCostResult } from "@/lib/true-cost";
import { objectId } from "@/lib/validation";
import { connectDb } from "@/server/db";
import {
  COMMUTE_MODES,
  CommuteFare,
  CommuteQueryStat,
  CommuteWorkplace,
  CommuteZone,
  FARE_DATA_SOURCES,
  Listing,
  PropertyCommuteCache,
  UserCommuteProfile,
  type ICommuteFare,
} from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { assertId } from "./access";
import { audit } from "./audit";

const { ObjectId } = mongoose.Types;

export function requirePermission(actor: Actor, permission: string) {
  if (actor.role !== "admin" || !(actor.permissions ?? []).includes(permission)) throw errors.forbidden("You don't have permission for this");
}

/* ---------------- Public reference data ---------------- */

export async function listZones() {
  await connectDb();
  return CommuteZone.find({}).sort({ city: 1, name: 1 }).select("name city state zoneType centroidLat centroidLng").lean();
}

export async function listWorkplaces() {
  await connectDb();
  return CommuteWorkplace.find({}).sort({ promoted: -1, name: 1 }).populate<{ zoneId: { _id: mongoose.Types.ObjectId; name: string } }>("zoneId", "name").lean();
}

/** Public fare lookup: only validated zone ids and modes; results are ranges, never a single "exact" fare. */
export const fareQuery = z.object({ from: objectId, to: objectId, mode: z.enum(COMMUTE_MODES).optional() });
export async function getFare(q: z.infer<typeof fareQuery>) {
  await connectDb();
  const [from, to] = await Promise.all([CommuteZone.exists({ _id: q.from }), CommuteZone.exists({ _id: q.to })]);
  if (!from || !to) throw errors.notFound("Unknown zone");
  const rows = await CommuteFare.find({ originZoneId: q.from, destinationZoneId: q.to, ...(q.mode ? { mode: q.mode } : {}) }).lean();
  await recordQuery(q.from, q.to, rows.length === 0);
  return rows.map((r) => ({
    mode: r.mode,
    fare: { min: r.fareMinNaira, typical: r.fareTypicalNaira, max: r.fareMaxNaira },
    durationMinutes: { min: r.durationMinMinutes, typical: r.durationTypicalMinutes, max: r.durationMaxMinutes },
    peakMultiplier: r.peakMultiplier,
    dataSource: r.dataSource,
    lastVerifiedAt: r.lastVerifiedAt,
    stale: isStale(r.lastVerifiedAt),
  }));
}

async function recordQuery(origin: string | mongoose.Types.ObjectId, dest: string | mongoose.Types.ObjectId, missing: boolean) {
  await CommuteQueryStat.updateOne(
    { originZoneId: new ObjectId(String(origin)), destinationZoneId: new ObjectId(String(dest)), day: toISODate(new Date()) },
    { $inc: { count: 1, missing: missing ? 1 : 0 } },
    { upsert: true },
  ).catch(() => {});
}

/* ---------------- Private commute profile ---------------- */

const sanitizeLabel = (s: string) => s.replace(/[<>"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);

export const commuteProfileSchema = z.object({
  workplaceZoneId: objectId.nullable().optional(),
  workplaceId: objectId.nullable().optional(),
  customLat: z.number().min(-90).max(90).nullable().optional(),
  customLng: z.number().min(-180).max(180).nullable().optional(),
  workplaceLabel: z.string().max(120).nullable().optional(),
  primaryMode: z.enum(COMMUTE_MODES).default("mixed"),
  monthlyIncomeNaira: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  maxCommuteBudgetPct: z.number().int().min(5).max(100).default(40),
  maxCommuteMinutes: z.number().int().min(5).max(300).nullable().optional(),
});

/** Owner-only. The only place income is ever returned. */
export async function getCommuteProfile(actor: Actor) {
  await connectDb();
  const p = await UserCommuteProfile.findOne({ userId: actor.userId }).select("+monthlyIncomeNaira").lean();
  if (!p) return null;
  const zone = p.workplaceZoneId ? await CommuteZone.findById(p.workplaceZoneId).select("name").lean() : null;
  return {
    workplaceZoneId: p.workplaceZoneId?.toString() ?? null,
    workplaceZoneName: zone?.name ?? null,
    workplaceId: p.workplaceId?.toString() ?? null,
    workplaceLabel: p.workplaceLabel ?? null,
    customLat: p.customLat ?? null,
    customLng: p.customLng ?? null,
    primaryMode: p.primaryMode,
    monthlyIncomeNaira: p.monthlyIncomeNaira ?? null,
    maxCommuteBudgetPct: p.maxCommuteBudgetPct,
    maxCommuteMinutes: p.maxCommuteMinutes ?? null,
  };
}

export async function putCommuteProfile(actor: Actor, input: z.infer<typeof commuteProfileSchema>) {
  await connectDb();
  let zoneId = input.workplaceZoneId ?? null;
  let label = input.workplaceLabel ? sanitizeLabel(input.workplaceLabel) : null;
  if (input.workplaceId) {
    const w = await CommuteWorkplace.findById(input.workplaceId).lean();
    if (!w) throw errors.validation("Unknown workplace", { workplaceId: ["Choose a workplace from the list"] });
    zoneId = w.zoneId.toString();
    label ??= w.name;
  }
  if (zoneId && !(await CommuteZone.exists({ _id: zoneId }))) throw errors.validation("Unknown zone", { workplaceZoneId: ["Choose an area from the list"] });
  await UserCommuteProfile.updateOne(
    { userId: actor.userId },
    {
      $set: {
        workplaceZoneId: zoneId,
        workplaceId: input.workplaceId ?? null,
        workplaceLabel: label,
        customLat: input.customLat ?? null,
        customLng: input.customLng ?? null,
        primaryMode: input.primaryMode,
        monthlyIncomeNaira: input.monthlyIncomeNaira ?? null,
        maxCommuteBudgetPct: input.maxCommuteBudgetPct,
        maxCommuteMinutes: input.maxCommuteMinutes ?? null,
      },
    },
    { upsert: true },
  );
  // Income is deliberately not included in the audit metadata.
  await audit(actor, "commute_profile.updated", "UserCommuteProfile", null, { workplaceZoneId: zoneId, hasIncome: input.monthlyIncomeNaira != null });
  return getCommuteProfile(actor);
}

/** Income for server-side ratio maths only. Never returned to clients or logged. */
async function privateIncome(userId: string): Promise<number | null> {
  const p = await UserCommuteProfile.findOne({ userId }).select("+monthlyIncomeNaira").lean();
  return p?.monthlyIncomeNaira ?? null;
}

/* ---------------- True cost ---------------- */

export interface ListingCostInputs {
  annualRentKobo: number;
  utilitiesMonthlyKobo?: number | null;
  commuteZoneId?: mongoose.Types.ObjectId | string | null;
}

/** Suggest the nearest zone (to the origin) that does have fare data to the destination. */
async function nearestZoneWithRoute(originZoneId: string, destZoneId: string) {
  const origin = await CommuteZone.findById(originZoneId).lean();
  if (!origin) return null;
  const withRoute = await CommuteFare.distinct("originZoneId", { destinationZoneId: destZoneId });
  const zones = await CommuteZone.find({ _id: { $in: withRoute, $ne: origin._id } }).lean();
  let best: { id: string; name: string; distanceM: number } | null = null;
  for (const z of zones) {
    const d = haversineM({ lat: origin.centroidLat, lng: origin.centroidLng }, { lat: z.centroidLat, lng: z.centroidLng });
    if (!best || d < best.distanceM) best = { id: z._id.toString(), name: z.name, distanceM: d };
  }
  return best;
}

export const trueCostBody = z.object({
  workplace_zone_id: objectId.optional(),
  income: z.number().int().min(0).max(1_000_000_000).optional(),
  mode: z.enum(COMMUTE_MODES).optional(),
});

export async function trueCostForInputs(
  inputs: ListingCostInputs,
  opts: { workplaceZoneId: string; income?: number | null; mode?: string | null },
): Promise<TrueCostResult & { origin: { id: string; name: string } | null; destination: { id: string; name: string }; suggestion: { id: string; name: string } | null; utilitiesIncluded: boolean }> {
  await connectDb();
  const dest = await CommuteZone.findById(assertId(opts.workplaceZoneId)).select("name").lean();
  if (!dest) throw errors.validation("Unknown workplace area");
  const originId = inputs.commuteZoneId ? String(inputs.commuteZoneId) : null;
  const origin = originId ? await CommuteZone.findById(originId).select("name").lean() : null;
  const rows = origin ? await CommuteFare.find({ originZoneId: origin._id, destinationZoneId: dest._id }).lean() : [];
  const fare = pickFare(rows, opts.mode);
  if (origin) await recordQuery(origin._id, dest._id, !fare);
  const result = computeTrueCost({
    annualRentNaira: Math.round(inputs.annualRentKobo / 100),
    utilitiesMonthlyNaira: Math.round((inputs.utilitiesMonthlyKobo ?? 0) / 100),
    fare,
    monthlyIncomeNaira: opts.income ?? null,
  });
  const suggestion = !fare && origin ? await nearestZoneWithRoute(origin._id.toString(), dest._id.toString()) : null;
  return {
    ...result,
    origin: origin ? { id: origin._id.toString(), name: origin.name } : null,
    destination: { id: dest._id.toString(), name: dest.name },
    suggestion: suggestion ? { id: suggestion.id, name: suggestion.name } : null,
    utilitiesIncluded: inputs.utilitiesMonthlyKobo != null,
  };
}

/** POST /api/properties/:id/true-cost. Income comes from the body or the caller's private profile; never echoed. */
export async function trueCostForListing(actor: Actor | null, listingId: string, body: z.infer<typeof trueCostBody>) {
  await connectDb();
  const l = await Listing.findOne({ _id: assertId(listingId), status: { $in: ["published", "let", "paused"] } })
    .select("annualRentKobo utilitiesMonthlyKobo commuteZoneId pricing.rentPeriod")
    .lean();
  if (!l) throw errors.notFound("Listing not found");
  if (l.pricing.rentPeriod === "nightly") throw errors.validation("True cost isn't available for short-lets");
  const profile = actor ? await UserCommuteProfile.findOne({ userId: actor.userId }).lean() : null;
  const zone = body.workplace_zone_id ?? profile?.workplaceZoneId?.toString();
  if (!zone) throw errors.validation("Choose your workplace area", { workplace_zone_id: ["Required"] });
  const income = body.income ?? (actor ? await privateIncome(actor.userId) : null);
  return trueCostForInputs(l, { workplaceZoneId: zone, income, mode: body.mode ?? profile?.primaryMode });
}

/** Standalone calculator: manual rent/utilities, no listing. */
export const manualTrueCostSchema = z.object({
  annualRentNaira: z.number().int().min(0).max(10_000_000_000),
  utilitiesMonthlyNaira: z.number().int().min(0).max(1_000_000_000).default(0),
  originZoneId: objectId,
  workplaceZoneId: objectId,
  income: z.number().int().min(0).max(1_000_000_000).optional(),
  mode: z.enum(COMMUTE_MODES).optional(),
});
export async function manualTrueCost(actor: Actor | null, input: z.infer<typeof manualTrueCostSchema>) {
  const income = input.income ?? (actor ? await privateIncome(actor.userId) : null);
  return trueCostForInputs(
    { annualRentKobo: input.annualRentNaira * 100, utilitiesMonthlyKobo: input.utilitiesMonthlyNaira * 100, commuteZoneId: input.originZoneId },
    { workplaceZoneId: input.workplaceZoneId, income, mode: input.mode },
  );
}

/* ---------------- Search cache (property_commute_cache) ---------------- */

type CacheListing = { _id: mongoose.Types.ObjectId; annualRentKobo?: number | null; utilitiesMonthlyKobo?: number | null };

/** Same formula as search and the listing card: rent/12 + stated utilities + typical monthly commute. */
function trueCostKobo(l: CacheListing, commuteTypicalNaira: number): number | null {
  if (!l.annualRentKobo || l.annualRentKobo <= 0) return null;
  return Math.round(l.annualRentKobo / 12 + (l.utilitiesMonthlyKobo ?? 0) + commuteTypicalNaira * 100);
}

async function upsertCache(listing: CacheListing, destZoneId: mongoose.Types.ObjectId, fare: ICommuteFare & { _id: mongoose.Types.ObjectId }) {
  const listingId = listing._id;
  const m = monthlyCommute(fare);
  await PropertyCommuteCache.updateOne(
    { propertyId: listingId, workplaceZoneId: destZoneId },
    {
      $set: {
        mode: fare.mode,
        estimatedMonthlyCommuteMinNaira: m.minNaira,
        estimatedMonthlyCommuteMaxNaira: m.maxNaira,
        estimatedMonthlyCommuteTypicalNaira: m.typicalNaira,
        estimatedOneWayMinutes: fare.durationTypicalMinutes,
        fareId: fare._id,
        trueCostTypicalKobo: trueCostKobo(listing, m.typicalNaira),
        calculatedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

/** Idempotent: rebuilds every cache row for one listing from the current fare matrix. */
export async function recomputeCacheForListing(listingId: string) {
  await connectDb();
  const l = await Listing.findById(listingId).select("commuteZoneId status annualRentKobo utilitiesMonthlyKobo").lean();
  if (!l) return 0;
  if (!l.commuteZoneId || l.status !== "published") {
    await PropertyCommuteCache.deleteMany({ propertyId: l._id });
    return 0;
  }
  const fares = await CommuteFare.find({ originZoneId: l.commuteZoneId }).lean();
  const byDest = new Map<string, typeof fares>();
  for (const f of fares) byDest.set(f.destinationZoneId.toString(), [...(byDest.get(f.destinationZoneId.toString()) ?? []), f]);
  let n = 0;
  for (const [dest, rows] of byDest) {
    const f = pickFare(rows);
    if (f) {
      await upsertCache(l, new ObjectId(dest), f);
      n++;
    }
  }
  // Remove rows for destinations that no longer have fare data.
  await PropertyCommuteCache.deleteMany({ propertyId: l._id, workplaceZoneId: { $nin: [...byDest.keys()].map((d) => new ObjectId(d)) } });
  return n;
}

/** After a fare row changes: refresh that origin→destination pair for every listing in the origin zone. */
export async function recomputeCacheForRoute(originZoneId: mongoose.Types.ObjectId, destZoneId: mongoose.Types.ObjectId) {
  const rows = await CommuteFare.find({ originZoneId, destinationZoneId: destZoneId }).lean();
  const f = pickFare(rows);
  const listings = await Listing.find({ commuteZoneId: originZoneId, status: "published" }).select("_id annualRentKobo utilitiesMonthlyKobo").lean();
  for (const l of listings) {
    if (f) await upsertCache(l, destZoneId, f);
    else await PropertyCommuteCache.deleteOne({ propertyId: l._id, workplaceZoneId: destZoneId });
  }
  return listings.length;
}

export async function recomputeAllCaches() {
  await connectDb();
  const ids = await Listing.find({ status: "published", commuteZoneId: { $ne: null } }).distinct("_id");
  let rows = 0;
  for (const id of ids) rows += await recomputeCacheForListing(id.toString());
  return { listings: ids.length, rows };
}

/* ---------------- Admin (commute_data permission) ---------------- */

export const fareFilter = z.object({
  origin: objectId.optional(),
  destination: objectId.optional(),
  stale: z.enum(["true", "false"]).optional(),
  source: z.enum(FARE_DATA_SOURCES).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export async function adminListFares(actor: Actor, f: z.infer<typeof fareFilter>) {
  requirePermission(actor, "commute_data");
  await connectDb();
  const filter: Record<string, unknown> = {};
  if (f.origin) filter.originZoneId = f.origin;
  if (f.destination) filter.destinationZoneId = f.destination;
  if (f.source) filter.dataSource = f.source;
  if (f.stale === "true") filter.lastVerifiedAt = { $lt: new Date(Date.now() - 90 * 86400_000) };
  const [items, total] = await Promise.all([
    CommuteFare.find(filter)
      .sort({ lastVerifiedAt: 1 })
      .skip((f.page - 1) * 50)
      .limit(50)
      .populate<{ originZoneId: { _id: mongoose.Types.ObjectId; name: string } }>("originZoneId", "name")
      .populate<{ destinationZoneId: { _id: mongoose.Types.ObjectId; name: string } }>("destinationZoneId", "name")
      .lean(),
    CommuteFare.countDocuments(filter),
  ]);
  return { items, total };
}

export const fareInput = z
  .object({
    originZoneId: objectId,
    destinationZoneId: objectId,
    mode: z.enum(COMMUTE_MODES),
    fareMinNaira: z.number().int().min(0).max(1_000_000),
    fareTypicalNaira: z.number().int().min(0).max(1_000_000),
    fareMaxNaira: z.number().int().min(0).max(1_000_000),
    durationMinMinutes: z.number().int().min(0).max(600),
    durationTypicalMinutes: z.number().int().min(0).max(600),
    durationMaxMinutes: z.number().int().min(0).max(600),
    peakMultiplier: z.number().min(1).max(5),
    dataSource: z.enum(FARE_DATA_SOURCES),
    lastVerifiedAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date"),
  })
  .superRefine((v, ctx) => {
    if (!(v.fareMinNaira <= v.fareTypicalNaira && v.fareTypicalNaira <= v.fareMaxNaira)) ctx.addIssue({ code: "custom", path: ["fareTypicalNaira"], message: "Fares must be min ≤ typical ≤ max" });
    if (!(v.durationMinMinutes <= v.durationTypicalMinutes && v.durationTypicalMinutes <= v.durationMaxMinutes)) ctx.addIssue({ code: "custom", path: ["durationTypicalMinutes"], message: "Durations must be min ≤ typical ≤ max" });
    if (Date.parse(v.lastVerifiedAt) > Date.now() + 86400_000) ctx.addIssue({ code: "custom", path: ["lastVerifiedAt"], message: "Can't be in the future" });
  });

function fareSnapshot(f: Omit<Partial<ICommuteFare>, "originZoneId" | "destinationZoneId">) {
  return {
    mode: f.mode,
    fare: [f.fareMinNaira, f.fareTypicalNaira, f.fareMaxNaira],
    duration: [f.durationMinMinutes, f.durationTypicalMinutes, f.durationMaxMinutes],
    peakMultiplier: f.peakMultiplier,
    dataSource: f.dataSource,
    lastVerifiedAt: f.lastVerifiedAt ? new Date(f.lastVerifiedAt).toISOString() : null,
  };
}

export async function adminUpsertFare(actor: Actor, id: string | null, input: z.infer<typeof fareInput>) {
  requirePermission(actor, "commute_data");
  await connectDb();
  const [o, d] = await Promise.all([CommuteZone.exists({ _id: input.originZoneId }), CommuteZone.exists({ _id: input.destinationZoneId })]);
  if (!o || !d) throw errors.validation("Unknown zone");
  const data = { ...input, lastVerifiedAt: new Date(input.lastVerifiedAt) };
  let before: Record<string, unknown> | null = null;
  let fareId: string;
  if (id) {
    const existing = await CommuteFare.findById(assertId(id)).lean();
    if (!existing) throw errors.notFound();
    before = fareSnapshot(existing);
    await CommuteFare.updateOne({ _id: existing._id }, { $set: data }, { runValidators: true });
    fareId = existing._id.toString();
    if (!existing.originZoneId.equals(input.originZoneId) || !existing.destinationZoneId.equals(input.destinationZoneId)) {
      await recomputeCacheForRoute(existing.originZoneId, existing.destinationZoneId);
    }
  } else {
    try {
      fareId = (await CommuteFare.create(data))._id.toString();
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw errors.conflict("A fare for this route and mode already exists — edit it instead");
      throw e;
    }
  }
  await audit(actor, id ? "commute.fare_updated" : "commute.fare_created", "CommuteFare", fareId, { before, after: fareSnapshot(data) });
  await recomputeCacheForRoute(new ObjectId(input.originZoneId), new ObjectId(input.destinationZoneId));
  return { fareId };
}

export const zoneInput = z.object({
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(40),
  centroidLat: z.number().min(-90).max(90),
  centroidLng: z.number().min(-180).max(180),
  zoneType: z.enum(["residential", "commercial", "mixed"]),
  electricityDefaultMonthlyNaira: z.number().int().min(0).max(10_000_000).nullable().optional(),
  waterDefaultMonthlyNaira: z.number().int().min(0).max(10_000_000).nullable().optional(),
});
export async function adminCreateZone(actor: Actor, input: z.infer<typeof zoneInput>) {
  requirePermission(actor, "commute_data");
  await connectDb();
  try {
    const z1 = await CommuteZone.create(input);
    await audit(actor, "commute.zone_created", "CommuteZone", z1._id.toString(), { after: input });
    return { zoneId: z1._id.toString() };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw errors.conflict("A zone with this name already exists in this city");
    throw e;
  }
}

export const workplaceInput = z.object({
  name: z.string().trim().min(2).max(80),
  zoneId: objectId,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  promoted: z.boolean().default(false),
});
export async function adminCreateWorkplace(actor: Actor, input: z.infer<typeof workplaceInput>) {
  requirePermission(actor, "commute_data");
  await connectDb();
  if (!(await CommuteZone.exists({ _id: input.zoneId }))) throw errors.validation("Unknown zone");
  try {
    const w = await CommuteWorkplace.create({ ...input, isCurated: true });
    await audit(actor, "commute.workplace_created", "CommuteWorkplace", w._id.toString(), { after: input });
    return { workplaceId: w._id.toString() };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw errors.conflict("A workplace with this name already exists");
    throw e;
  }
}

export async function adminCommuteOverview(actor: Actor) {
  requirePermission(actor, "commute_data");
  await connectDb();
  const staleBefore = new Date(Date.now() - 90 * 86400_000);
  const since = toISODate(new Date(Date.now() - 30 * 86400_000));
  const [zones, workplaces, pairs, stale, bySource, top, missing] = await Promise.all([
    CommuteZone.countDocuments(),
    CommuteWorkplace.countDocuments(),
    CommuteFare.countDocuments(),
    CommuteFare.countDocuments({ lastVerifiedAt: { $lt: staleBefore } }),
    CommuteFare.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$dataSource", n: { $sum: 1 } } }]),
    CommuteQueryStat.aggregate<{ _id: { o: mongoose.Types.ObjectId; d: mongoose.Types.ObjectId }; count: number; missing: number }>([
      { $match: { day: { $gte: since } } },
      { $group: { _id: { o: "$originZoneId", d: "$destinationZoneId" }, count: { $sum: "$count" }, missing: { $sum: "$missing" } } },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]),
    CommuteQueryStat.aggregate<{ _id: { o: mongoose.Types.ObjectId; d: mongoose.Types.ObjectId }; missing: number }>([
      { $match: { day: { $gte: since }, missing: { $gt: 0 } } },
      { $group: { _id: { o: "$originZoneId", d: "$destinationZoneId" }, missing: { $sum: "$missing" } } },
      { $sort: { missing: -1 } },
      { $limit: 15 },
    ]),
  ]);
  const zoneIds = [...top, ...missing].flatMap((t) => [t._id.o, t._id.d]);
  const names = new Map((await CommuteZone.find({ _id: { $in: zoneIds } }).select("name").lean()).map((z) => [z._id.toString(), z.name]));
  const pair = (t: { _id: { o: mongoose.Types.ObjectId; d: mongoose.Types.ObjectId } }) => `${names.get(t._id.o.toString()) ?? "?"} → ${names.get(t._id.d.toString()) ?? "?"}`;
  return {
    zones,
    workplaces,
    pairs,
    stale,
    bySource: Object.fromEntries(bySource.map((s) => [s._id, s.n])),
    topPairs: top.map((t) => ({ pair: pair(t), count: t.count, missing: t.missing })),
    missingPairs: missing.map((t) => ({ pair: pair(t), missing: t.missing })),
  };
}
