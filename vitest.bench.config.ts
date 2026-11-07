import { defineConfig } from "vitest/config";
import base from "./vitest.config";

/** Benchmarks only: `npm run bench:true-cost`. Not part of `npm test`. */
export default defineConfig({ ...base, test: { ...base.test, include: ["tests/bench/**/*.test.ts"] } });
