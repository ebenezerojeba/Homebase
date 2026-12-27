import { MongoMemoryReplSet } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

let rs: MongoMemoryReplSet | undefined;

// A single-node replica set, so multi-document transactions are exercised exactly as on Atlas.
export async function setup(project: TestProject) {
  // The database can fail to start when the computer is short of memory. That says nothing about the code, so try again.
  for (let attempt = 1; !rs; attempt++) {
    try {
      rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" }, instanceOpts: [{ launchTimeout: 120_000 }] });
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  project.provide("mongoUri", rs.getUri());
}

export async function teardown() {
  await rs?.stop();
}
