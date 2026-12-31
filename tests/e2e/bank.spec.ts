import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

const UNDATED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function axe(page: Page, label: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), label).toEqual([]);
}

test("pick habits from the task bank; Heart habits grow Heart", async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login");
  await page.evaluate(() => localStorage.setItem("hl-tour-done", "true"));
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill("Bea");
  await page.getByLabel("Email", { exact: true }).fill(`bea-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("League name").fill("Bank crew");

  // Browse: categories, search, a cap of five.
  await page.getByRole("button", { name: "Browse 120 habit ideas" }).click();
  const picker = page.getByRole("dialog", { name: "Habit ideas" });
  await expect(picker.locator(".bank-item")).toHaveCount(20);
  await axe(page, "picker");
  await picker.getByRole("tab", { name: "Heart" }).click();
  await expect(picker.locator(".bank-item")).toHaveCount(21);
  await picker.getByRole("button", { name: /Text a friend/ }).click();
  await picker.getByRole("tab", { name: "Together" }).click();
  await picker.getByRole("button", { name: /Group walk/ }).click();
  await picker.getByRole("searchbox", { name: "Search habit ideas" }).fill("water");
  await expect(picker.locator(".bank-item")).toHaveCount(2);
  await picker.getByRole("button", { name: /Drink 8 glasses of water/ }).click();
  await picker.getByRole("searchbox", { name: "Search habit ideas" }).fill("");
  await picker.getByRole("tab", { name: "Mind" }).click();
  await picker.getByRole("button", { name: /Journal/ }).click();
  await expect(picker.getByText("5/5 habits (full)")).toBeVisible();
  await expect(picker.getByRole("button", { name: /Study 30 min/ })).toBeDisabled();
  await picker.getByRole("button", { name: /Journal/ }).click(); // tap again to remove
  await picker.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Create league", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await expect(page.locator("button.task")).toHaveText([/Go to the gym/, /Text a friend/, /Group walk/, /Drink 8 glasses of water/]);

  // A Heart habit check-in grows Heart.
  const chooser = page.waitForEvent("filechooser");
  await page.locator("button.task").filter({ hasText: "Text a friend" }).click();
  await (await chooser).setFiles({ name: "shot.png", mimeType: "image/png", buffer: UNDATED_PNG });
  await expect(page.locator(".task-done").filter({ hasText: "Text a friend" })).toBeVisible();
  await page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name: "Stats" }).click();
  await expect(page.getByText("Strongest: Heart")).toBeVisible();

  // The host adds one more from ideas.
  await page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name: "League" }).click();
  await page.getByRole("button", { name: "League options" }).click();
  await page.getByRole("button", { name: /^Manage/ }).click();
  await page.getByRole("button", { name: "Browse habit ideas" }).click();
  const add = page.getByRole("dialog", { name: "Add from ideas" });
  await add.getByRole("tab", { name: "Mind" }).click();
  await add.getByRole("button", { name: /Read 10 pages/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Read 10 pages added." })).toBeVisible();
  await expect(add.getByRole("button", { name: /Read 10 pages/ })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});
