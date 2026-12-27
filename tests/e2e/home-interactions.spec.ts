import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** The homepage's four interactions, on a desktop, a phone and with reduced motion. */
const OUT = path.join(os.tmpdir(), "homebase-e2e", "visual");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `ix-${name}.png`) });
const opacity = (page: Page, css: string) => page.locator(css).first().evaluate((e) => Number(getComputedStyle(e).opacity));

for (const view of [
  { name: "desktop", options: { viewport: { width: 1440, height: 900 } } },
  { name: "phone", options: { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } },
]) {
  test(`homepage interactions work on a ${view.name}`, async ({ browser }) => {
    mkdirSync(OUT, { recursive: true });
    const page = await (await browser.newContext(view.options)).newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    await shot(page, `${view.name}-1-hero`);

    // The building answers the search.
    const scene = page.locator("[data-size]");
    await expect(scene).toHaveAttribute("data-size", "1");
    await page.locator('select[name="category"]').selectOption("three_bedroom");
    await expect(scene).toHaveAttribute("data-size", "3");
    await expect.poll(() => opacity(page, '.lb-warm[data-bay="0"]')).toBe(1);
    await page.locator('select[name="when"]').selectOption("upcoming");
    await expect(page.locator(".lb-van")).toHaveCSS("visibility", "visible");
    await page.locator(".lb-win").nth(4).click({ force: true });
    await expect(page.locator(".lb-win[data-lit]")).toHaveCount(1);
    await page.waitForTimeout(1400);
    await shot(page, `${view.name}-2-hero-changed`);

    // Take the agent out.
    const take = page.getByRole("button", { name: "Take the agent out" });
    await take.scrollIntoViewIfNeeded();
    await page.getByLabel(/^Agent's fee you were quoted/).fill("15");
    await page.getByLabel(/^Rent for a year/).fill("6");
    await expect(page.getByText("₦300,000", { exact: true })).toBeVisible();
    await shot(page, `${view.name}-3-middle`);
    await take.click();
    await expect(page.getByText("Stays in your pocket")).toBeVisible();
    await page.waitForTimeout(900);
    await shot(page, `${view.name}-4-middle-out`);

    // One flat changes hands as the page scrolls.
    const top = await page.locator(".ho").evaluate((e) => e.getBoundingClientRect().top + scrollY - 64);
    const length = await page.locator(".ho").evaluate((e) => e.clientHeight - innerHeight + 64);
    for (let step = 0; step < 5; step++) {
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top + length * (step / 5 + 0.16));
      await page.waitForTimeout(900);
      await expect(page.locator(".ho-step").nth(step)).toHaveAttribute("data-state", "now");
      await shot(page, `${view.name}-5-handover-${step + 1}`);
    }

    // Would you two get on?
    const early = page.getByRole("group", { name: "Bedtime" }).getByLabel("Early");
    await early.scrollIntoViewIfNeeded();
    await shot(page, `${view.name}-6-flatmate`);
    await early.check();
    await page.getByRole("group", { name: "Noise" }).getByLabel("Quiet").check();
    await page.getByRole("group", { name: "Guests" }).getByLabel("Rarely").check();
    await page.getByRole("group", { name: "Cleaning" }).getByLabel("Spotless").check();
    await expect(page.getByText("100%", { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, `${view.name}-7-flatmate-match`);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

    // Leaving and coming back starts cleanly.
    await page.goto("/safety");
    await page.goBack();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
    await page.context().close();
  });
}

test("with reduced motion the handover is a plain list with no long scroll", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage();
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await page.locator(".ho").evaluate((e) => e.clientHeight)).toBeLessThan(900);
  for (const li of await page.locator(".ho-step").all()) await expect(li).toHaveCSS("opacity", "1");
  await page.locator(".ho").scrollIntoViewIfNeeded();
  await shot(page, "reduced-handover");
});
