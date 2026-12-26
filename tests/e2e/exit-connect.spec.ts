import { expect, test, type Browser, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoClient } from "mongodb";

/**
 * ExitConnect end to end: an outgoing tenant lists, the landlord approves from the emailed link, a seeker
 * enquires and visits, and the landlord chooses them. Runs on the throwaway e2e database only.
 */
const TMP = path.join(os.tmpdir(), "homebase-e2e");
const SHOTS = path.join(TMP, "visual");
const OUTBOX = path.join(TMP, "outbox.jsonl");
const run = Date.now().toString(36);
const LEAVER = { name: "Amara Obi", email: `leaver-${run}@example.test`, password: "leaver-pass-1234" };
const LANDLORD = { name: "Bisi Lawal", email: `exit-ll-${run}@example.test`, password: "landlord-pass-123" };
const SEEKER = { name: "Kemi Ade", email: `exit-sk-${run}@example.test`, password: "seeker-pass-1234" };
const TITLE = `Airy mini flat ${run}`;

async function mail(to: string, pattern: RegExp) {
  for (let i = 0; i < 60; i++) {
    const rows = existsSync(OUTBOX) ? readFileSync(OUTBOX, "utf8").trim().split("\n").filter(Boolean) : [];
    for (const row of rows.reverse()) {
      const m = JSON.parse(row) as { to: string; text: string };
      const hit = m.to === to ? m.text.match(pattern) : null;
      if (hit) return hit[0];
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`No email to ${to}`);
}

async function register(browser: Browser, who: typeof LEAVER, role: "Landlord" | "Renter") {
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 860 } })).newPage();
  await page.goto("/register");
  await page.waitForLoadState("networkidle");
  await page.getByText(role, { exact: true }).click();
  await page.getByLabel(/^Full\ name( \*)?$/).fill(who.name);
  await page.getByLabel(/^Email( \*)?$/).fill(who.email);
  await page.getByLabel(/^Password( \*)?$/).fill(who.password);
  await page.getByLabel(/privacy notice/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  await page.goto(await mail(who.email, /http:\/\/localhost:\d+\/verify-email\?token=[\w%-]+/));
  await expect(page).toHaveURL(role === "Landlord" ? /\/landlord$/ : /\/tenant$/);
  return page;
}

const shot = (page: Page, name: string, fullPage = true) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
/** A plain test pattern: these are not photos of a real home. */
async function patterns(page: Page, n: number) {
  return page.evaluate(async (count) => {
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = 720;
      const x = c.getContext("2d")!;
      x.fillStyle = ["#7d9a93", "#b9a98c", "#8796a8"][i % 3]!;
      x.fillRect(0, 0, 960, 720);
      x.fillStyle = "rgba(255,255,255,.35)";
      x.fillRect(120 + i * 60, 160, 300, 380);
      x.fillStyle = "#fff";
      x.font = "40px sans-serif";
      x.fillText(`TEST PATTERN ${i + 1} ${performance.now()}`, 60, 80);
      out.push(c.toDataURL("image/jpeg", 0.8).split(",")[1]!);
    }
    return out;
  }, n);
}

// Sign-ups are limited to 5 an hour per address and the other specs use all 5, so hand back the ones used here.
test.afterAll(async () => {
  const mongo = await MongoClient.connect("mongodb://127.0.0.1:27077/?replicaSet=testset");
  await mongo.db("homebase_e2e").collection("ratelimits").deleteMany({});
  await mongo.close();
});

test("a home goes from announced to reserved, with the landlord deciding", async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const leaver = await register(browser, LEAVER, "Renter");
  const landlord = await register(browser, LANDLORD, "Landlord");
  const seeker = await register(browser, SEEKER, "Renter");

  // --- The wizard: each step is checked before the next one opens.
  await leaver.goto("/tenant/exit-connect/new");
  await leaver.waitForLoadState("networkidle");
  await leaver.getByRole("button", { name: "Continue" }).click();
  await expect(leaver.getByRole("heading", { name: "The place" })).toBeVisible();
  await leaver.getByLabel(/^Local government area/).selectOption("Lagos Mainland");
  await leaver.getByLabel(/^Neighbourhood/).fill("Yaba");
  await leaver.getByLabel(/^Street address/).fill(`9 Hidden Lane ${run}`);
  await leaver.getByLabel(/^Type of home/).selectOption("mini_flat");
  await leaver.getByLabel(/^Bedrooms/).fill("1");
  await leaver.getByLabel(/^Bathrooms/).fill("1");
  await shot(leaver, "exit-wizard");
  await leaver.getByRole("button", { name: "Continue" }).click();
  await leaver.getByLabel(/^Title/).fill(TITLE);
  await leaver.getByLabel(/^Description/).fill("Second floor, two windows in the living room, a prepaid meter and borehole water. The road floods in July.");
  await leaver.getByText("Prepaid meter", { exact: true }).click();
  await leaver.getByRole("button", { name: "Continue" }).click();
  await leaver.getByLabel(/^Rent/).fill("900,000");
  await leaver.getByLabel("Caution fee").fill("100000");
  await leaver.getByLabel(/I confirm nobody will charge/).check();
  await expect(leaver.getByText("₦1,000,000")).toBeVisible();
  await leaver.getByRole("button", { name: "Continue" }).click();
  const out = new Date(Date.now() + 40 * 86400_000).toISOString().slice(0, 10);
  await leaver.getByLabel(/^When do you move out/).fill(out);
  await leaver.getByRole("button", { name: "Save draft and add photos" }).click();
  await expect(leaver).toHaveURL(/\/tenant\/exit-connect\/[a-f0-9]{24}$/);
  const id = leaver.url().split("/").pop()!;

  // --- Photos, then the approval request.
  await expect(leaver.getByRole("button", { name: "Ask for approval" })).toBeDisabled();
  const files = (await patterns(leaver, 3)).map((b, i) => ({ name: `p${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") }));
  await leaver.locator('input[type="file"]').setInputFiles(files);
  await expect(leaver.getByRole("button", { name: "Ask for approval" })).toBeEnabled();
  await leaver.getByLabel(/^Landlord's name/).fill(LANDLORD.name);
  await leaver.getByLabel(/^Landlord's email/).fill(LANDLORD.email);
  await leaver.getByRole("button", { name: "Ask for approval" }).click();
  await expect(leaver.getByText("Request sent to your landlord")).toBeVisible();

  // --- Before approval: public, clearly pending, address hidden, no visits.
  await seeker.goto("/exit-connect");
  await seeker.waitForLoadState("networkidle");
  await expect(seeker.getByRole("heading", { level: 1, name: "Homes about to be free" })).toBeVisible();
  await expect(seeker.locator("article", { hasText: TITLE }).getByText("Landlord approval pending")).toBeVisible();
  await shot(seeker, "exit-discovery");
  await seeker.goto(`/exit-connect/${id}`);
  await seeker.waitForLoadState("networkidle");
  await expect(seeker.getByText("This home may not become available", { exact: false })).toBeVisible();
  await expect(seeker.getByRole("button", { name: "Request Inspection" })).toBeDisabled();
  await expect(seeker.getByText("9 Hidden Lane", { exact: false })).toHaveCount(0);
  await seeker.getByRole("button", { name: "Contact Listing Owner" }).click();
  await seeker.getByLabel(/considered as the next tenant/).check();
  await seeker.getByRole("button", { name: "Send message" }).click();
  await expect(seeker).toHaveURL(/\/tenant\/messages\//);

  // --- The landlord approves from the emailed link. Signed out, the link asks them to sign in and comes back.
  const link = await mail(LANDLORD.email, /http:\/\/localhost:\d+\/exit-connect\/approve\/[\w%-]+/);
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(link);
  await anon.getByRole("link", { name: "Sign in as a landlord" }).click();
  await anon.waitForLoadState("networkidle");
  await anon.getByLabel(/^Email/).fill(LANDLORD.email);
  await anon.getByLabel(/^Password/).fill(LANDLORD.password);
  await anon.getByRole("button", { name: "Sign in" }).click();
  await expect(anon).toHaveURL(/\/exit-connect\/approve\//);
  await landlord.goto(link);
  await landlord.waitForLoadState("networkidle");
  await expect(landlord.getByText("9 Hidden Lane", { exact: false })).toBeVisible();
  await expect(landlord.getByRole("button", { name: "Approve listing" })).toBeDisabled();
  await shot(landlord, "exit-approve");
  await landlord.getByLabel(/This is my property/).check();
  await landlord.getByLabel(/is my tenant here/).check();
  await landlord.getByLabel(/rent, charges and dates/).check();
  await landlord.getByLabel(/^You are/).selectOption("owner");
  await landlord.getByRole("button", { name: "Approve listing" }).click();
  await expect(landlord).toHaveURL(new RegExp(`/landlord/exit-connect/${id}`));
  await landlord.goto(link);
  await expect(landlord.getByRole("heading", { name: "This link no longer works" })).toBeVisible();

  // --- Approved by someone whose ID we haven't checked: the label says exactly that.
  await seeker.goto(`/exit-connect/${id}`);
  await seeker.waitForLoadState("networkidle");
  await expect(seeker.getByText("Approved, landlord not verified").first()).toBeVisible();
  await shot(seeker, "exit-details");
  await seeker.getByRole("button", { name: "Request Inspection" }).click();
  await seeker.getByLabel("Date").fill(new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10));
  await seeker.getByLabel("Time").fill("11:00");
  await seeker.getByRole("button", { name: "Request this time" }).click();
  await expect(seeker.getByText("Waiting for confirmation")).toBeVisible();

  await leaver.goto(`/tenant/exit-connect/${id}`);
  await leaver.waitForLoadState("networkidle");
  await leaver.getByRole("button", { name: "Recommend to landlord" }).click();
  await expect(leaver.getByText("Recommended to landlord")).toBeVisible();
  await leaver.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(leaver.getByText("Confirmed", { exact: true })).toBeVisible();
  await shot(leaver, "exit-manage");
  await seeker.goto("/tenant/exit-connect/inspections");
  await expect(seeker.getByText("9 Hidden Lane", { exact: false })).toBeVisible();

  // --- Only the landlord can choose the next tenant.
  await expect(leaver.getByRole("button", { name: "Choose Kemi" })).toHaveCount(0);
  await landlord.goto(`/landlord/exit-connect/${id}`);
  await landlord.waitForLoadState("networkidle");
  await landlord.getByRole("button", { name: "Choose Kemi" }).click();
  await landlord.getByRole("dialog").getByRole("button", { name: "Choose Kemi" }).click();
  await expect(landlord.getByText("Reserved", { exact: true })).toBeVisible();
  await shot(landlord, "exit-landlord");
  await seeker.goto("/tenant/exit-connect");
  await expect(seeker.getByText("Chosen by landlord")).toBeVisible();

  // --- Phones: nothing scrolls sideways and the contact action stays in reach.
  const phone = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  for (const [url, name] of [["/", "m-home"], ["/exit-connect", "m-exit"], [`/exit-connect/${id}`, "m-exit-details"], ["/homes", "m-homes"], ["/login", "m-login"], ["/list", "m-list"], ["/safety", "m-safety"], ["/roommates", "m-roommates"]] as const) {
    await phone.goto(url);
    await phone.waitForLoadState("networkidle");
    await noSideScroll(phone);
    await shot(phone, name);
  }
  await phone.goto("/");
  await phone.waitForLoadState("networkidle");
  await phone.getByRole("button", { name: "Open menu" }).click();
  await phone.getByRole("navigation", { name: "Marketplace" }).getByRole("link", { name: /Upcoming vacancies/ }).click();
  await expect(phone).toHaveURL(/\/exit-connect$/);
  await expect(phone.getByRole("button", { name: "Open menu" })).toBeVisible();
  await phone.close();
});

test("admins see ExitConnect, and reduced motion shows everything at once", async ({ browser }) => {
  const mongo = await MongoClient.connect("mongodb://127.0.0.1:27077/?replicaSet=testset");
  try {
    const users = mongo.db("homebase_e2e").collection("users");
    // Reuse the seeker's password hash for a throwaway admin in the throwaway database.
    const seed = await users.findOne({ email: SEEKER.email });
    await users.insertOne({ name: "Ops Admin", email: `ops-${run}@example.test`, role: "admin", adminPermissions: ["moderation", "verification", "analytics"], passwordHash: seed!.passwordHash, emailVerifiedAt: new Date(), status: "active", emailOptOut: [], failedLoginCount: 0, createdAt: new Date(), updatedAt: new Date() });
  } finally {
    await mongo.close();
  }
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1360, height: 860 } });
  const admin = await ctx.newPage();
  const problems: string[] = [];
  admin.on("pageerror", (e) => problems.push(e.message));
  admin.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  await admin.goto("/");
  await admin.waitForLoadState("networkidle");
  await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(admin, "home");
  await admin.goto("/login");
  await admin.waitForLoadState("networkidle");
  await admin.getByLabel(/^Email/).fill(`ops-${run}@example.test`);
  await admin.getByLabel(/^Password/).fill(SEEKER.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.waitForLoadState("networkidle");
  await shot(admin, "admin");
  await admin.goto("/admin/exit-connect");
  await expect(admin.getByText(TITLE)).toBeVisible();
  for (const tab of ["approvals", "activity", "numbers"]) {
    await admin.goto(`/admin/exit-connect?tab=${tab}`);
    await expect(admin.getByRole("heading", { level: 1, name: "ExitConnect" })).toBeVisible();
  }
  await shot(admin, "admin-exit-numbers");
  expect(problems).toEqual([]);
});
