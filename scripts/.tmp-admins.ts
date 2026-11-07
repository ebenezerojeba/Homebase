import dns from "node:dns";
import { MongoClient } from "mongodb";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
const c = await MongoClient.connect(process.env.MONGODB_URI!);
const admins = await c.db(process.env.MONGODB_DB).collection("users").find({ role: "admin" }).project({ email: 1, adminPermissions: 1, status: 1 }).toArray();
console.log(admins.map((a) => `${a.email} ${a.status} perms=${JSON.stringify(a.adminPermissions ?? [])}`).join("\n") || "no admins");
await c.close();
