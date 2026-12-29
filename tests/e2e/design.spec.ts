import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Tab layout coverage (every tab, widths, keyboard, reduced motion) lives in tabs.spec.ts.

test("login, signup and populated dashboard accessibility", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  for (const state of ["signin", "signup"]) {
    if (state === "signup") await page.getByRole("button", { name: "New here? Create an account" }).click();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.failureSummary) }))).toEqual([]);
  }
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible(); // demo sign-in has finished redirecting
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
  const liveLp = await page.locator(".head-rank strong").innerText();
  await page.getByRole("link", { name: "Preview Monday" }).click();
  await expect(page.getByRole("heading", { name: /A fresh week.*Your wins stay with you/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your weekly rank" }).locator(".rank-points")).toHaveText(/0\s*League Points/);
  await page.locator("summary").filter({ hasText: "Your past weeks" }).click();
  await expect(page.getByText("Personal best week", { exact: true })).toBeVisible();
  await expect(page.locator(".history-row")).not.toHaveCount(0);
  await page.screenshot({ path: "artifacts/monday-preview.png", fullPage: true });
  await page.getByRole("link", { name: "Back to today", exact: true }).click();
  await expect(page).toHaveURL(liveUrl);
  await expect(page.locator(".head-rank strong")).toHaveText(liveLp);
});
