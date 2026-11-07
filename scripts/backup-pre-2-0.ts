/**
 * Pre-migration backup for Homebase 2.0 (read-only against the database).
 * Saves every collection's index definitions and all `conversations` documents (the only documents the
 * migration modifies) as Extended JSON to BACKUP_DIR, which must be outside the repository.
 * Usage: BACKUP_DIR=C:/path DNS_SERVERS=8.8.8.8,1.1.1.1 npx tsx --env-file=.env.production.local scripts/backup-pre-2-0.ts
 */
import dns from "node:dns";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BSON, MongoClient } from "mongodb";

const { EJSON } = BSON;

if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(","));

async function main() {
  const dir = process.env.BACKUP_DIR;
  if (!dir) throw new Error("Set BACKUP_DIR");
  const out = path.join(dir, `homebase-pre-2-0-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(out, { recursive: true });
  const client = await MongoClient.connect(process.env.MONGODB_URI!);
  const db = client.db(process.env.MONGODB_DB);
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const indexes: Record<string, unknown> = {};
  const counts: Record<string, number> = {};
  for (const c of collections) {
    indexes[c.name] = await db.collection(c.name).indexes();
    counts[c.name] = await db.collection(c.name).estimatedDocumentCount();
  }
  writeFileSync(path.join(out, "indexes.json"), EJSON.stringify(indexes, null, 2));
  writeFileSync(path.join(out, "counts.json"), JSON.stringify(counts, null, 2));
  const convs = await db.collection("conversations").find({}).toArray();
  writeFileSync(path.join(out, "conversations.ejson"), EJSON.stringify(convs));
  console.log(`backup written to ${out}`);
  console.log(`collections: ${collections.length}, conversations saved: ${convs.length}`);
  await client.close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
