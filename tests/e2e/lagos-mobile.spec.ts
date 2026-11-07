import { expect, test, type Page } from "@playwright/test";

/** No page should scroll sideways on a small phone. */
async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("public marketplace pages fit a 360px phone; demo pages are always labelled", async ({ browser }) => {
  const phone = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: /Rent directly from the landlord/ })).toBeVisible();
  await noHorizontalOverflow(phone);

  await phone.goto("/homes");
  await expect(phone.getByRole("heading", { name: "Homes to rent in Lagos" })).toBeVisible();
  await expect(phone.getByLabel("LGA")).toBeVisible();
  await noHorizontalOverflow(phone);
  await phone.goto("/homes?view=map&lga=Eti-Osa&student_friendly=true&sort=updated");
  await expect(phone.getByRole("link", { name: "Map" })).toHaveAttribute("aria-current", "page");
  await noHorizontalOverflow(phone);

  await phone.goto("/demo");
  await expect(phone.getByText(/DEMO MODE/)).toBeVisible();
  await expect(phone.getByText("Demo", { exact: true }).first()).toBeVisible();
  await noHorizontalOverflow(phone);
  const firstDemo = phone.locator('a[href^="/demo/homes/demo-"]').first();
  await firstDemo.click();
  await expect(phone).toHaveURL(/\/demo\/homes\/demo-/);
  await expect(phone.getByText(/DEMO MODE/)).toBeVisible();
  await expect(phone.getByText(/Demo · fictional/)).toBeVisible();
  await expect(phone.getByText("Total upfront cost")).toBeVisible();
  await noHorizontalOverflow(phone);
  // Full-screen gallery opens and closes.
  await phone.getByRole("button", { name: /full screen/ }).first().click();
  await expect(phone.getByRole("dialog")).toBeVisible();
  await phone.getByRole("button", { name: "Close" }).click();
  await expect(phone.getByRole("dialog")).toHaveCount(0);

  // In demo mode, example homes on the live pages are labelled and open the demo pages.
  await phone.goto("/homes");
  await expect(phone.getByText(/Demo mode: homes marked DEMO are examples/)).toBeVisible();
  const demoLinks = phone.locator('a[href*="demo-"]');
  expect(await demoLinks.count()).toBeGreaterThan(0);
  for (const href of await demoLinks.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) expect(href).toMatch(/^\/demo\/homes\/demo-/);
  await expect(phone.getByRole("heading", { name: /Example homes/ })).toBeVisible();

  // Admin pages are not reachable signed out.
  await phone.goto("/admin/listings");
  await expect(phone).toHaveURL(/\/login/);
  await phone.close();
});
