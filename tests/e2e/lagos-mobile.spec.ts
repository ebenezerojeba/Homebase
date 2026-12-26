import { expect, test, type Page } from "@playwright/test";

/** No page should scroll sideways on a small phone. */
async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("public marketplace pages fit a 360px phone", async ({ browser }) => {
  const phone = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: /Your next home is closer than you think/ })).toBeVisible();
  await noHorizontalOverflow(phone);

  await phone.goto("/homes");
  await expect(phone.getByRole("heading", { name: "Homes to rent in Lagos" })).toBeVisible();
  await expect(phone.getByLabel("LGA")).toBeVisible();
  await noHorizontalOverflow(phone);
  await phone.goto("/homes?view=map&lga=Eti-Osa&student_friendly=true&sort=updated");
  await expect(phone.getByRole("link", { name: "Map" })).toHaveAttribute("aria-current", "page");
  await noHorizontalOverflow(phone);

  // Admin pages are not reachable signed out.
  await phone.goto("/admin/listings");
  await expect(phone).toHaveURL(/\/login/);
  await phone.close();
});
