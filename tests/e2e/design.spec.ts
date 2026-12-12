import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const width of [320, 390, 768, 1440]) {
  test(`demo, crest gallery, weekly history and accessibility at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/login");
    await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
    await expect(page.getByRole("heading", { name: "The little wins club" })).toBeVisible();
    await expect(page.getByText("Sample league · viewing as Alex")).toBeVisible();
    await page.getByText("How do ranks work?", { exact: true }).click();
    await page.locator("summary").filter({ hasText: "Your past weeks" }).click();
    await expect(page.getByText("Personal best week", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `artifacts/demo-${width}.png`, fullPage: true });
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) }))).toEqual([]);
    await page.getByRole("button", { name: "Switch to Sam ↔" }).click();
    await expect(page.getByText("Sample league · viewing as Sam")).toBeVisible();
    // Persisted demos may have been seeded on a previous day; do not fabricate a new win.
    await expect(page.getByRole("button", { name: "Move for 20 minutes", exact: true })).toBeVisible();
  });
}

test("keyboard access and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await page.getByRole("button", { name: "Refresh", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Up to date · refreshes automatically")).toBeVisible();
  const transition = await page.locator(".progress-fill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(transition).toBe("0s");
});

test("login, signup and populated dashboard accessibility", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  for (const state of ["signin", "signup"]) {
    if (state === "signup") await page.getByRole("button", { name: "New here? Create an account" }).click();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.failureSummary) }))).toEqual([]);
  }
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await page.getByRole("link", { name: "Habit League home" }).click();
  await page.locator("summary").filter({ hasText: "Start a league" }).click();
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.failureSummary) }))).toEqual([]);
  await page.screenshot({ path: "artifacts/dashboard-demo-mobile.png", fullPage: true });
});

test("Monday preview uses the real reset calculation without mutating live progress", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await expect(page).toHaveURL(/\/league\//);
  const liveUrl = page.url();
  const liveLp = await page.getByRole("region", { name: "Your weekly rank" }).locator(".rank-points").innerText();
  await page.getByRole("link", { name: "Preview Monday" }).click();
  await expect(page.getByRole("heading", { name: /A fresh week.*Your wins stay with you/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your weekly rank" }).locator(".rank-points")).toHaveText(/0\s*League Points/);
  await page.locator("summary").filter({ hasText: "Your past weeks" }).click();
  await expect(page.getByText("Personal best week", { exact: true })).toBeVisible();
  await expect(page.locator(".history-row")).not.toHaveCount(0);
  await page.screenshot({ path: "artifacts/monday-preview.png", fullPage: true });
  await page.getByRole("link", { name: "Back to today", exact: true }).click();
  await expect(page).toHaveURL(liveUrl);
  await expect(page.getByRole("region", { name: "Your weekly rank" }).locator(".rank-points")).toHaveText(liveLp);
});
