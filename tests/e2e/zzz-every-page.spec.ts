import { expect, test, type Browser, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { MongoClient } from "mongodb";

/**
 * Opens every page a person can reach by following links, as each kind of person, on a desktop and a phone.
 * Fails on: errors in the console, dead links, missing images, sideways scrolling, content that jumps while
 * loading, more or fewer than one page heading, and accessibility problems (axe, WCAG 2.2 AA).
 * Runs last, so the other specs have filled the throwaway database. Screenshots are saved outside the project.
 */
const OUT = path.join(os.tmpdir(), "homebase-e2e", "pages");
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const PASSWORD = "every-page-pass-1";
const ORIGIN = "http://localhost:3100";

type Who = { key: string; name?: string; fresh?: "tenant" | "landlord" | "admin"; start: string[] };
const PUBLIC = ["/", "/homes", "/homes?view=map", "/exit-connect", "/rooms", "/roommates", "/student", "/list", "/safety", "/compare", "/privacy", "/terms", "/tools/rent-calculator", "/tools/true-cost-calculator", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/email/unsubscribe", "/no-such-page"];
const PEOPLE: Who[] = [
  { key: "visitor", start: PUBLIC },
  { key: "tenant", name: "Amaka Bello", start: ["/tenant"] },
  { key: "leaver", name: "Amara Obi", start: ["/tenant", "/tenant/exit-connect"] },
  { key: "landlord", name: "Chidi Okafor", start: ["/landlord"] },
  { key: "exit-landlord", name: "Bisi Lawal", start: ["/landlord/exit-connect", "/landlord/listings"] },
  { key: "new-renter", fresh: "tenant", start: ["/tenant", "/tenant/exit-connect/new", "/rooms/new", "/roommates/profile", "/tenant/commute", "/tenant/rooms", "/tenant/roommates"] },
  { key: "new-landlord", fresh: "landlord", start: ["/landlord", "/landlord/partner"] },
  { key: "admin", fresh: "admin", start: ["/admin", "/admin/audit"] },
];

/** One visit per kind of page: ids and tokens are the only difference between two listings. */
const kind = (href: string) => {
  const u = new URL(href, ORIGIN);
  return u.pathname.replace(/[a-f0-9]{24}/g, ":id").replace(/(approve|invite)\/[^/]+/, "$1/:token") + (u.searchParams.get("view") ? `?view=${u.searchParams.get("view")}` : "");
};

/** Public pages that are the same for everyone are opened once, as a visitor. Their links are still checked for everyone. */
const SAME_FOR_ALL = /^\/(homes|exit-connect|rooms|roommates|student|list|safety|compare|privacy|terms|tools\/.*)(\?.*)?$/;

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function open(browser: Browser, phone: boolean) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" } : { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { const s = e as unknown as { value: number; hadRecentInput: boolean }; if (!s.hadRecentInput) w.__cls += s.value; })).observe({ type: "layout-shift", buffered: true });
  });
  return ctx.newPage();
}

for (const who of PEOPLE) {
  test(`every page works for: ${who.key}`, async ({ browser }) => {
    test.setTimeout(900_000);
    mkdirSync(OUT, { recursive: true });
    const mongo = await MongoClient.connect("mongodb://127.0.0.1:27077/?replicaSet=testset");
    const db = mongo.db("homebase_e2e");
    let email = "";
    if (who.fresh) {
      email = `${who.key}@example.test`;
      const now = new Date();
      await db.collection("users").updateOne({ email }, { $set: { name: `Test ${who.key}`, email, role: who.fresh, ...(who.fresh === "admin" ? { adminPermissions: ["moderation", "analytics", "verification", "commute_data"] } : {}), emailVerifiedAt: now, status: "active", emailOptOut: [], failedLoginCount: 0, createdAt: now, updatedAt: now, passwordHash: await bcrypt.hash(PASSWORD, 10) } }, { upsert: true });
    } else if (who.name) {
      const u = await db.collection("users").findOneAndUpdate({ name: who.name }, { $set: { passwordHash: await bcrypt.hash(PASSWORD, 10) } }, { sort: { createdAt: -1 } });
      test.skip(!u, "The journey that creates this person has not run");
      email = u!.email as string;
    }
    await db.collection("ratelimits").deleteMany({});
    await mongo.close();

    const problems: string[] = [];
    const visited: string[] = [];
    const links = new Map<string, string>();
    const badImages = new Set<string>();
    const queue = [...who.start];
    const seen = new Set(queue.map(kind));

    for (const phone of [false, true]) {
      const page = await open(browser, phone);
      const view = phone ? "phone" : "desktop";
      let at = "";
      page.on("pageerror", (e) => problems.push(`${view} ${at}: script error: ${e.message.slice(0, 200)}`));
      page.on("console", (m) => {
        const from = m.location().url;
        if (m.type() === "error" && !(from && !from.startsWith(ORIGIN)) && !(at === "/no-such-page" && /404/.test(m.text()))) problems.push(`${view} ${at}: console: ${m.text().slice(0, 240)} ${from}`);
      });
      // The fixtures use tiny stand-in files, so ask whether each image arrived, not whether it can be drawn.
      page.on("response", (r) => { if (r.request().resourceType() === "image" && r.url().startsWith(ORIGIN) && r.status() >= 400) badImages.add(r.url()); });
      if (email) await signIn(page, email);
      for (const url of phone ? visited : queue) {
        at = url;
        const res = await page.goto(url, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
        await page.waitForTimeout(phone ? 100 : 500);
        if (!phone) visited.push(url);
        if ((res?.status() ?? 0) >= 400 && url !== "/no-such-page") problems.push(`${view} ${url}: status ${res?.status()}`);
        const facts = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cls: (window as unknown as { __cls: number }).__cls,
          h1: [...document.querySelectorAll("h1")].filter((h) => h.getClientRects().length).length,
          title: document.title,
          
          links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.href),
        }));
        if (facts.over > 1) problems.push(`${view} ${url}: scrolls sideways by ${facts.over}px`);
        if (facts.cls > 0.1) problems.push(`${view} ${url}: content jumps while loading (${facts.cls.toFixed(3)})`);
        if (facts.h1 !== 1) problems.push(`${view} ${url}: ${facts.h1} page headings`);
        if (!facts.title) problems.push(`${view} ${url}: no title`);
        badImages.forEach((s) => problems.push(`${view} ${url}: image missing ${s}`));
        badImages.clear();
        await page.evaluate(AXE);
        const axe = await page.evaluate(() => (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[]; failureSummary: string }[] }[] }> } }).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }));
        for (const v of axe.violations) for (const n of v.nodes.slice(0, 4)) problems.push(`${view} ${url}: axe ${v.impact} ${v.id}: ${n.target.join(" ").slice(0, 160)} | ${n.failureSummary.split("\n")[1]?.trim().slice(0, 170)}`);
        await page.screenshot({ path: path.join(OUT, `${who.key}${kind(url).replace(/[^\w-]+/g, "_")}-${view}.jpg`), type: "jpeg", quality: 60, fullPage: true });
        if (phone) continue;
        for (const href of facts.links) {
          const u = new URL(href);
          if (u.origin !== ORIGIN) continue;
          if (!links.has(u.pathname + u.search)) links.set(u.pathname + u.search, url);
          const k = kind(href);
          if (seen.has(k) || u.pathname.startsWith("/api/") || (email && SAME_FOR_ALL.test(k))) continue;
          seen.add(k);
          queue.push(u.pathname + u.search);
        }
      }
      if (!phone) {
        // Links whose kind of page was opened above still have to resolve themselves.
        const rest = [...links].filter(([p]) => !visited.includes(p));
        for (const [p, where] of rest) {
          const r = await page.request.get(p, { maxRedirects: 3 });
          if (r.status() >= 400) problems.push(`dead link ${r.status()}: ${p} (on ${where})`);
        }
      }
      await page.context().close();
    }
    writeFileSync(path.join(OUT, `${who.key}.json`), JSON.stringify({ visited, links: links.size, problems }, null, 1));
    expect(problems, `${visited.length} pages opened`).toEqual([]);
  });
}
