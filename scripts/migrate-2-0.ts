/**
 * Homebase 2.0 migration. Safe, additive and idempotent — never drops collections or documents.
 *  1. Marks pre-2.0 conversations as kind "tenancy".
 *  2. Replaces the old full unique index on conversations (tenancyId, tenantId) with a partial one,
 *     so marketplace conversations (no tenancy) don't collide. Dropping an index removes no data.
 *  3. Creates all model indexes.
 *  4. Upserts reference data: Nigerian institutions (factual, approximate campus points).
 *  5. Lagos marketplace: adds missing starter neighbourhoods (never overwrites admin edits) and sets
 *     lastConfirmedAt on published listings that predate it (submission was the landlord's confirmation).
 * Usage: DNS_SERVERS=8.8.8.8,1.1.1.1 npx tsx --env-file=.env.production.local scripts/migrate-2-0.ts
 */
import dns from "node:dns";
import mongoose from "mongoose";

if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(","));

async function main() {
  process.env.APP_SECRET ??= "x".repeat(32);
  await mongoose.connect(process.env.MONGODB_URI!, { dbName: process.env.MONGODB_DB, autoIndex: false });
  const db = mongoose.connection.db!;

  const tagged = await db.collection("conversations").updateMany({ kind: { $exists: false } }, { $set: { kind: "tenancy" } });
  console.log(`conversations tagged as tenancy: ${tagged.modifiedCount}`);

  const existing = await db.collection("conversations").indexes().catch(() => []);
  const old = existing.find((i) => i.name === "tenancyId_1_tenantId_1" && !i.partialFilterExpression);
  if (old) {
    await db.collection("conversations").dropIndex("tenancyId_1_tenantId_1");
    console.log("dropped legacy index conversations.tenancyId_1_tenantId_1 (replaced by a partial unique index)");
  }

  await import("../src/server/models/index");
  await import("../src/server/providers/payments").catch(() => null);
  for (const model of Object.values(mongoose.models)) {
    await model.createIndexes();
  }
  console.log(`indexes ensured for ${Object.keys(mongoose.models).length} models`);

  // Backfill the denormalised true cost on commute-cache rows written before it existed (derived data only).
  const cache = db.collection("property_commute_cache");
  const stale = await cache.find({ trueCostTypicalKobo: { $exists: false } }).project({ propertyId: 1, estimatedMonthlyCommuteTypicalNaira: 1 }).toArray();
  if (stale.length) {
    const listings = new Map(
      (await db.collection("listings").find({ _id: { $in: stale.map((r) => r.propertyId) } }).project({ annualRentKobo: 1, utilitiesMonthlyKobo: 1 }).toArray()).map((l) => [l._id.toString(), l]),
    );
    for (const r of stale) {
      const l = listings.get(r.propertyId.toString());
      const value = l && l.annualRentKobo > 0 ? Math.round(l.annualRentKobo / 12 + (l.utilitiesMonthlyKobo ?? 0) + r.estimatedMonthlyCommuteTypicalNaira * 100) : null;
      await cache.updateOne({ _id: r._id }, { $set: { trueCostTypicalKobo: value } });
    }
  }
  console.log(`commute cache rows backfilled: ${stale.length}`);

  const { INSTITUTIONS } = await import("../src/lib/reference-data");
  for (const i of INSTITUTIONS) {
    await db.collection("institutions").updateOne(
      { slug: i.slug },
      { $set: { name: i.name, shortName: i.shortName, city: i.city, state: i.state, campuses: [...i.campuses], location: { type: "Point", coordinates: [i.lng, i.lat] } } },
      { upsert: true },
    );
  }
  console.log(`institutions upserted: ${INSTITUTIONS.length}`);

  const { LAGOS_LGAS, LAGOS_NEIGHBOURHOODS, slugify } = await import("../src/lib/lagos");
  const { Neighbourhood, Listing } = await import("../src/server/models");
  let added = 0;
  for (const lga of LAGOS_LGAS) {
    for (const [i, name] of LAGOS_NEIGHBOURHOODS[lga].entries()) {
      const r = await Neighbourhood.updateOne({ state: "Lagos", lga, slug: slugify(name) }, { $setOnInsert: { name, active: true, sortOrder: (i + 1) * 10 } }, { upsert: true });
      added += r.upsertedCount;
    }
  }
  console.log(`neighbourhoods added: ${added}`);
  const confirmed = await Listing.updateMany({ status: "published", lastConfirmedAt: null, publishedAt: { $ne: null } }, [{ $set: { lastConfirmedAt: "$publishedAt", lastConfirmedBy: "landlord" } }], { updatePipeline: true });
  console.log(`published listings given a confirmation date: ${confirmed.modifiedCount}`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
