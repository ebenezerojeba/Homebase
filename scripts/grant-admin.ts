/**
 * Grant or revoke admin permissions (audit-logged). Admin accounts can't be created from the web UI.
 * Usage: npx tsx --env-file=.env.local scripts/grant-admin.ts admin@example.com moderation,verification,commute_data
 *        npx tsx --env-file=.env.local scripts/grant-admin.ts admin@example.com all
 */
import dns from "node:dns";
import mongoose from "mongoose";

if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(","));
const ALL = ["users", "moderation", "verification", "commute_data", "analytics", "payments_view"];

async function main() {
  const [email, perms] = process.argv.slice(2);
  if (!email || !perms) {
    console.error("Usage: grant-admin.ts <email> <perm,perm|all|none>");
    process.exit(1);
  }
  const list = perms === "all" ? ALL : perms === "none" ? [] : perms.split(",").map((p) => p.trim());
  const bad = list.filter((p) => !ALL.includes(p));
  if (bad.length) {
    console.error(`Unknown permission(s): ${bad.join(", ")}. Valid: ${ALL.join(", ")}`);
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI!, { dbName: process.env.MONGODB_DB });
  const db = mongoose.connection.db!;
  const r = await db.collection("users").findOneAndUpdate({ email: email.toLowerCase(), role: "admin" }, { $set: { adminPermissions: list } }, { returnDocument: "after" });
  if (!r) {
    console.error("No admin account with that email.");
    process.exit(1);
  }
  await db.collection("auditlogs").insertOne({ actorId: null, actorRole: "system", action: "admin.permissions_set_via_script", resourceType: "User", resourceId: r._id, metadata: { permissions: list }, at: new Date() });
  console.log(`${email}: ${list.join(", ") || "(none)"}`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
