import { expect, test, type Browser, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoClient, ObjectId } from "mongodb";

/**
 * Marketplace + true-cost journey against the in-memory e2e database (see playwright.config.ts).
 * Commute zones and fares are inserted straight into that throwaway database: never a real one.
 */
const OUTBOX = path.join(os.tmpdir(), "homebase-e2e", "outbox.jsonl");
const DB_URI = "mongodb://127.0.0.1:27077/?replicaSet=testset";
const DB_NAME = "homebase_e2e";
const run = Date.now().toString(36);
const LANDLORD = { name: "Tunde Adeyemi", email: `ml-${run}@example.test`, password: "landlord-pass-123" };
const SEEKER = { name: "Ngozi Eze", email: `seeker-${run}@example.test`, password: "seeker-pass-1234" };
const INCOME = 412_345; // distinctive, so we can check it never leaks into pages or search results

async function waitForLink(to: string, pattern: RegExp) {
  for (let i = 0; i < 40; i++) {
    const lines = existsSync(OUTBOX) ? readFileSync(OUTBOX, "utf8").trim().split("\n").filter(Boolean) : [];
    for (let j = lines.length - 1; j >= 0; j--) {
      const m = JSON.parse(lines[j]!) as { to: string; text: string };
      const hit = m.to === to ? m.text.match(pattern) : null;
      if (hit) return hit[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email to ${to}`);
}

async function go(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

async function register(browser: Browser, who: { name: string; email: string; password: string }, role: "Landlord" | "Renter") {
  const page = await (await browser.newContext()).newPage();
  await go(page, "/register");
  await page.getByText(role, { exact: true }).click();
  await page.getByLabel(/^Full\ name( \*)?$/).fill(who.name);
  await page.getByLabel(/^Email( \*)?$/).fill(who.email);
  await page.getByLabel(/^Password( \*)?$/).fill(who.password);
  await page.getByLabel(/privacy notice/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  await go(page, await waitForLink(who.email, /http:\/\/localhost:\d+\/verify-email\?token=[\w%-]+/));
  return page;
}

/** JSON call from inside the page, so the session cookie and same-origin checks apply as for a real user. */
async function call<T>(page: Page, url: string, body?: unknown, method?: string): Promise<T> {
  return page.evaluate(
    async ([u, b, m]) => {
      const res = await fetch(u as string, { method: (m as string) ?? (b ? "POST" : "GET"), headers: b ? { "content-type": "application/json" } : undefined, body: b ? JSON.stringify(b) : undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(`${u}: ${JSON.stringify(data)}`);
      return data;
    },
    [url, body ?? null, method ?? null] as const,
  ) as Promise<T>;
}

async function uploadPng(page: Page, listingId: string, seed: number) {
  await page.evaluate(
    async ([id, s]) => {
      const bytes = new Uint8Array(72);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      bytes.fill(s as number, 8);
      const fd = new FormData();
      fd.append("file", new File([bytes], `photo-${s}.png`, { type: "image/png" }));
      fd.append("kind", "listing_image");
      fd.append("listingId", id as string);
      const res = await fetch("/api/assets", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
    },
    [listingId, seed] as const,
  );
}

function listingBody(title: string, neighbourhood: string, zoneId: string, rentNaira: number) {
  return {
    listingType: "direct_landlord",
    title,
    description: "Clean, well-kept flat with prepaid meter and borehole water in a quiet, secure close near the main road.",
    category: "two_bedroom",
    address: { state: "Lagos", city: "Lagos", lga: "Lagos Mainland", neighbourhood, line1: `7 Private Close, ${title}` },
    commuteZoneId: zoneId,
    bedrooms: 2,
    bathrooms: 2,
    furnishing: "unfurnished",
    accommodation: "private",
    facilities: ["prepaid_meter"],
    pricing: { rentPeriod: "annual", rentNaira, cautionDepositNaira: 0, serviceChargeAnnualNaira: 0, agencyFeeNaira: 0, legalFeeNaira: 0, otherCharges: [] },
    availableFrom: new Date().toISOString().slice(0, 10),
  };
}

test("seeker finds homes by true monthly cost, and income never leaks", async ({ browser }) => {
  // Reference data in the throwaway e2e database.
  const client = await MongoClient.connect(DB_URI);
  const db = client.db(DB_NAME);
  const now = new Date();
  const zones = { yaba: new ObjectId(), lekki: new ObjectId(), vi: new ObjectId() };
  await db.collection("commute_zones").insertMany([
    { _id: zones.yaba, name: `E2E Yaba ${run}`, city: "Lagos", state: "Lagos", zoneType: "residential", centroidLat: 6.51, centroidLng: 3.37 },
    { _id: zones.lekki, name: `E2E Lekki ${run}`, city: "Lagos", state: "Lagos", zoneType: "residential", centroidLat: 6.45, centroidLng: 3.47 },
    { _id: zones.vi, name: `E2E VI ${run}`, city: "Lagos", state: "Lagos", zoneType: "commercial", centroidLat: 6.43, centroidLng: 3.42 },
  ]);
  await db.collection("commute_workplaces").insertOne({ name: `E2E Tower ${run}`, zoneId: zones.vi, lat: 6.43, lng: 3.42, isCurated: true, promoted: true, createdAt: now });
  const fare = (origin: ObjectId, typical: number, minutes: number) => ({
    originZoneId: origin, destinationZoneId: zones.vi, mode: "mixed",
    fareMinNaira: Math.round(typical * 0.8), fareTypicalNaira: typical, fareMaxNaira: Math.round(typical * 1.4),
    durationMinMinutes: minutes - 10, durationTypicalMinutes: minutes, durationMaxMinutes: minutes + 30,
    peakMultiplier: 1.2, dataSource: "field_survey", lastVerifiedAt: now, createdAt: now, updatedAt: now,
  });
  await db.collection("commute_fare_matrix").insertMany([fare(zones.yaba, 1000, 70), fare(zones.lekki, 500, 35)]);

  // Landlord (identity-verified, so listings publish immediately) lists two homes.
  const landlord = await register(browser, LANDLORD, "Landlord");
  await db.collection("users").updateOne({ email: LANDLORD.email }, { $set: { identityVerifiedAt: now } });
  // Cheaper rent but a long, expensive commute…
  const far = await call<{ listingId: string }>(landlord, "/api/listings", listingBody(`Far flat ${run}`, "Yaba", zones.yaba.toString(), 1_200_000));
  // …versus higher rent with a short, cheap commute: lower true monthly cost.
  const near = await call<{ listingId: string }>(landlord, "/api/listings", listingBody(`Near flat ${run}`, "Lekki", zones.lekki.toString(), 1_320_000));
  for (const [i, l] of [far, near].entries()) {
    for (let p = 0; p < 3; p++) await uploadPng(landlord, l.listingId, 10 + i * 10 + p);
    const r = await call<{ status: string }>(landlord, `/api/listings/${l.listingId}`, { action: "submit", attestCharges: true, attestAuthority: true });
    expect(r.status).toBe("published");
  }

  // Seeker sets workplace and private income.
  const seeker = await register(browser, SEEKER, "Renter");
  await expect(seeker).toHaveURL(/\/tenant$/);
  await expect(seeker.getByRole("heading", { name: /Welcome, Ngozi/ })).toBeVisible();
  await go(seeker, "/tenant/commute");
  await seeker.getByLabel("Where you work or study").selectOption({ label: `E2E Tower ${run}` });
  await seeker.getByLabel(/Monthly take-home income/).fill(String(INCOME));
  await seeker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(seeker.getByText(/True cost now shows on every home/)).toBeVisible();

  // Sort by true cost: the pricier-rent home with the short commute comes first.
  await go(seeker, `/homes?q=${run}&sort=true_cost`);
  const cards = seeker.locator("article h3");
  await expect(cards.first()).toHaveText(`Near flat ${run}`);
  await expect(cards.nth(1)).toHaveText(`Far flat ${run}`);
  await expect(seeker.getByText(/true cost/).first()).toBeVisible();
  const html = await seeker.content();
  expect(html).not.toContain(String(INCOME));
  expect(html).not.toContain(INCOME.toLocaleString("en-NG"));

  // The search API never returns income either.
  const api = await call<Record<string, unknown>>(seeker, `/api/properties/search?q=${run}&sort=true_cost&workplace_zone_id=${zones.vi}&max_true_cost_pct=50`);
  expect(JSON.stringify(api)).not.toContain(String(INCOME));

  // Listing page: true-cost card with affordability; exact street hidden before a confirmed inspection.
  await seeker.getByRole("link", { name: new RegExp(`Near flat ${run}`) }).first().click();
  await seeker.waitForLoadState("networkidle");
  await expect(seeker.getByRole("heading", { name: "True monthly cost" })).toBeVisible();
  await expect(seeker.getByText(/% of income/)).toBeVisible();
  await expect(seeker.getByText("7 Private Close")).toHaveCount(0);
  await expect(seeker.getByText("No agency fee").first()).toBeVisible();
  expect(await seeker.content()).not.toContain(String(INCOME));

  // Save, then see it ranked on the dashboard.
  await seeker.getByRole("button", { name: "Save this home" }).first().click(); // the main button; similar homes have their own
  await expect(seeker.getByText("Saved to your homes")).toBeVisible();
  await go(seeker, "/tenant/saved");
  await expect(seeker.locator("article h3").first()).toHaveText(`Near flat ${run}`);
  await expect(seeker.getByText(/Ranked by true monthly cost/)).toBeVisible();

  await client.close();
});

test("public marketplace pages render for visitors", async ({ page }) => {
  for (const [url, heading] of [
    ["/", /Your next home is closer than you think/],
    ["/homes", /Homes to rent/],
    ["/student", /Student housing/],
    ["/roommates", /Find a roommate/],
    ["/rooms", /Rooms to share/],
    ["/tools/true-cost-calculator", /True cost calculator/],
    ["/tools/rent-calculator", /Move-in cost calculator/],
    ["/safety", /Renting safely/],
    ["/list", /List your property free/],
  ] as const) {
    await go(page, url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  // Income in a URL is ignored rather than used.
  await go(page, "/homes?income=999999&sort=true_cost");
  await expect(page.getByRole("heading", { level: 1, name: /Homes to rent/ })).toBeVisible();
});
