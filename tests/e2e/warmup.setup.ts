import { test as setup, expect } from "@playwright/test";

// Dev mode compiles each route on first request. Visit the login page, the
// league app and every tab once so the app tests (several workers at once)
// don't race a cold compile and click buttons before the page is interactive.
setup("warm up the dev server", async ({ page }) => {
  setup.setTimeout(180_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible({ timeout: 120_000 });
  for (const name of ["Friends", "League", "Stats", "Profile"]) {
    await page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name }).click();
    await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`), { timeout: 60_000 });
  }
  await page.goto("/demo/next-week");
  await page.goto("/");
  await page.goto("/login");
});
