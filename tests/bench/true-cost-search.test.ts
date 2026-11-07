import mongoose from "mongoose";
import { writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { CommuteZone, Listing, PropertyCommuteCache, UserCommuteProfile } from "@/server/models";
import { searchListings, searchQuery } from "@/server/services/listings";
import { makeUser } from "../support/factories";

/**
 * Benchmark (not part of `npm test`): true-cost sorted search over 10,000 published listings in 30 zones,
 * against an in-memory MongoDB. Run with `npm run bench:true-cost`.
 */
const LISTINGS = 10_000;
const ZONES = 30;
const RUNS = Number(process.env.BENCH_RUNS ?? 30);

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  return { p50: Math.round(q(0.5)), p95: Math.round(q(0.95)), max: Math.round(s[s.length - 1]!) };
}

async function time(fn: () => Promise<unknown>) {
  await fn(); // warm-up
  const out: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    await fn();
    out.push(performance.now() - t);
  }
  return stats(out);
}

it(`true-cost search over ${LISTINGS} listings`, { timeout: 600_000 }, async () => {
  const zones = await CommuteZone.insertMany(Array.from({ length: ZONES }, (_, i) => ({ name: `Zone ${i}`, city: "Lagos", state: "Lagos", zoneType: "residential", centroidLat: 6.4 + i * 0.01, centroidLng: 3.3 + i * 0.01 })));
  const work = zones[0]!;
  const landlord = new mongoose.Types.ObjectId();
  const now = new Date();
  const docs = Array.from({ length: LISTINGS }, (_, i) => {
    const rent = 600_000 + ((i * 7919) % 60) * 50_000;
    return {
      _id: new mongoose.Types.ObjectId(),
      landlordId: landlord,
      listingType: "direct_landlord",
      title: `Listing ${i}`,
      description: "Benchmark listing with enough words to look like a real description of a flat.",
      category: ["self_contained", "mini_flat", "two_bedroom", "three_bedroom"][i % 4],
      address: { state: i % 5 === 0 ? "Oyo" : "Lagos", city: "Lagos", lga: "LGA", neighbourhood: `Area ${i % ZONES}`, line1: null },
      commuteZoneId: zones[i % ZONES]!._id,
      institutionIds: [],
      bedrooms: 1 + (i % 3),
      bathrooms: 1,
      furnishing: "unfurnished",
      accommodation: "private",
      facilities: [],
      pricing: { rentPeriod: "annual", rentKobo: rent * 100, upfrontMonths: 1, cautionDepositKobo: 0, serviceChargeAnnualKobo: 0, electricityMonthlyKobo: null, waterMonthlyKobo: null, agencyFeeKobo: 0, legalFeeKobo: 0, otherCharges: [] },
      annualRentKobo: rent * 100,
      moveInTotalKobo: rent * 100,
      utilitiesMonthlyKobo: 2_000_000,
      noAgencyFee: true,
      utilitiesInfo: {},
      availableFrom: now,
      imageAssetIds: [],
      imageCaptions: [],
      floorPlanAssetIds: [],
      status: "published",
      verification: "unverified",
      flags: [],
      moderation: {},
      stats: { views: 0, saves: 0, enquiries: 0, applications: 0, viewings: 0 },
      publishedAt: new Date(now.getTime() - i * 60_000),
      createdAt: now,
      updatedAt: now,
    };
  });
  for (let i = 0; i < docs.length; i += 2000) await Listing.collection.insertMany(docs.slice(i, i + 2000));
  // ~85% of listings sit in zones that have fare data to the workplace (5 zones have none).
  const cache = docs
    .filter((_, i) => i % ZONES >= 5)
    .map((d, i) => {
      const typical = 25_000 + (i % 40) * 600;
      return { propertyId: d._id, workplaceZoneId: work._id, mode: "mixed", estimatedMonthlyCommuteMinNaira: 20_000 + (i % 40) * 500, estimatedMonthlyCommuteTypicalNaira: typical, estimatedMonthlyCommuteMaxNaira: 35_000 + (i % 40) * 800, estimatedOneWayMinutes: 20 + (i % 90), fareId: new mongoose.Types.ObjectId(), trueCostTypicalKobo: Math.round(d.annualRentKobo / 12 + d.utilitiesMonthlyKobo + typical * 100), calculatedAt: now };
    });
  for (let i = 0; i < cache.length; i += 2000) await PropertyCommuteCache.collection.insertMany(cache.slice(i, i + 2000));

  const seeker = await makeUser("tenant");
  await UserCommuteProfile.create({ userId: seeker.userId, workplaceZoneId: work._id, primaryMode: "mixed", monthlyIncomeNaira: 450_000, maxCommuteBudgetPct: 40 });
  const w = work._id.toString();

  const results = {
    "newest (no commute)": await time(() => searchListings(searchQuery.parse({ sort: "newest" }), null)),
    "true_cost sort": await time(() => searchListings(searchQuery.parse({ workplace_zone_id: w, sort: "true_cost" }), null)),
    "true_cost + state + max price": await time(() => searchListings(searchQuery.parse({ workplace_zone_id: w, sort: "true_cost", state: "Lagos", max_price: "2000000" }), null)),
    "true_cost + max 60 min + ≤40% income": await time(() => searchListings(searchQuery.parse({ workplace_zone_id: w, sort: "true_cost", max_commute_minutes: "60", max_true_cost_pct: "40" }), seeker)),
  };
  console.log(`\nTrue-cost search benchmark — ${LISTINGS} listings, ${cache.length} cache rows, ${RUNS} runs each (ms)`);
  console.table(results);
  writeFileSync(path.join(os.tmpdir(), "homebase-bench.json"), JSON.stringify({ listings: LISTINGS, cacheRows: cache.length, runs: RUNS, results }, null, 2));
  const first = await searchListings(searchQuery.parse({ workplace_zone_id: w, sort: "true_cost" }), null);
  expect(first.items.length).toBe(24);
  for (let i = 1; i < first.items.length; i++) expect(first.items[i]!.commute!.trueCostTypicalNaira).toBeGreaterThanOrEqual(first.items[i - 1]!.commute!.trueCostTypicalNaira);
});
