/**
 * DEVELOPMENT ONLY: seeds approximate Lagos zones, workplaces and a fare matrix so the true-cost
 * features can be tried locally. Every fare row is data_source = "manual_estimate" (low confidence)
 * with a last_verified_at date; some are deliberately older than 90 days to show the stale badge.
 * Refuses to run against production. Real fares are entered by admins in /admin/commute.
 * Usage: npx tsx --env-file=.env.local scripts/seed-commute-dev.ts
 */
import mongoose from "mongoose";

export async function seedCommuteDev(db: mongoose.mongo.Db, now = new Date()) {
  const { DEV_LAGOS_ZONES, DEV_WORKPLACES, ISLAND_ZONES } = await import("../src/lib/reference-data");
  const { haversineM } = await import("../src/lib/marketplace");
  const zoneIds = new Map<string, mongoose.Types.ObjectId>();
  for (const z of DEV_LAGOS_ZONES) {
    const r = await db.collection("commute_zones").findOneAndUpdate(
      { city: "Lagos", name: z.name },
      {
        $set: { state: "Lagos", centroidLat: z.lat, centroidLng: z.lng, zoneType: z.type, electricityDefaultMonthlyNaira: z.type === "commercial" ? null : 25000, waterDefaultMonthlyNaira: z.type === "commercial" ? null : 5000 },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true, returnDocument: "after" },
    );
    zoneIds.set(z.name, r!._id as mongoose.Types.ObjectId);
  }
  for (const w of DEV_WORKPLACES) {
    await db.collection("commute_workplaces").updateOne(
      { name: w.name },
      { $set: { zoneId: zoneIds.get(w.zone), lat: w.lat, lng: w.lng, isCurated: true, promoted: false }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
  }
  const destinations = [...new Set(DEV_WORKPLACES.map((w) => w.zone))];
  let rows = 0;
  let i = 0;
  for (const origin of DEV_LAGOS_ZONES) {
    for (const destName of destinations) {
      const dest = DEV_LAGOS_ZONES.find((z) => z.name === destName)!;
      const km = haversineM({ lat: origin.lat, lng: origin.lng }, { lat: dest.lat, lng: dest.lng }) / 1000 * 1.35; // road factor
      const crossesBridge = ISLAND_ZONES.has(origin.name) !== ISLAND_ZONES.has(destName);
      const typical = Math.round((250 + km * 55 + (crossesBridge ? 300 : 0)) / 50) * 50;
      const dur = Math.round(10 + km * 3.4 + (crossesBridge ? 20 : 0));
      // Deterministic spread of verification dates: every 7th row is stale (> 90 days).
      const ageDays = i % 7 === 0 ? 120 : (i * 13) % 80;
      i++;
      const lastVerifiedAt = new Date(now.getTime() - ageDays * 86400_000);
      const base = {
        originZoneId: zoneIds.get(origin.name),
        destinationZoneId: zoneIds.get(destName),
        dataSource: "manual_estimate",
        lastVerifiedAt,
        updatedAt: now,
      };
      await db.collection("commute_fare_matrix").updateOne(
        { originZoneId: base.originZoneId, destinationZoneId: base.destinationZoneId, mode: "mixed" },
        {
          $set: {
            ...base,
            fareMinNaira: Math.round(typical * 0.8),
            fareTypicalNaira: typical,
            fareMaxNaira: Math.round(typical * 1.4),
            durationMinMinutes: Math.round(dur * 0.7),
            durationTypicalMinutes: dur,
            durationMaxMinutes: Math.round(dur * 1.9),
            peakMultiplier: 1.3,
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true },
      );
      rows++;
      if (km < 18) {
        const rh = Math.round((900 + km * 320) / 100) * 100;
        await db.collection("commute_fare_matrix").updateOne(
          { originZoneId: base.originZoneId, destinationZoneId: base.destinationZoneId, mode: "ride_hailing" },
          {
            $set: { ...base, fareMinNaira: Math.round(rh * 0.85), fareTypicalNaira: rh, fareMaxNaira: Math.round(rh * 1.6), durationMinMinutes: Math.round(dur * 0.5), durationTypicalMinutes: Math.round(dur * 0.75), durationMaxMinutes: Math.round(dur * 1.5), peakMultiplier: 1.8 },
            $setOnInsert: { createdAt: now },
          },
          { upsert: true },
        );
        rows++;
      }
    }
  }
  return { zones: zoneIds.size, workplaces: DEV_WORKPLACES.length, fareRows: rows };
}

async function main() {
  const uri = process.env.MONGODB_URI ?? "";
  if (process.env.NODE_ENV === "production" || /prod/i.test(uri) || /prod|^homebase$/i.test(process.env.MONGODB_DB ?? "")) {
    console.error("Refusing to seed fabricated fare data into a production database.");
    process.exit(1);
  }
  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB });
  console.log(await seedCommuteDev(mongoose.connection.db!));
  await mongoose.disconnect();
}

if (process.argv[1]?.includes("seed-commute-dev")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
