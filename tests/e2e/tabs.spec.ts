import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// 1x1 PNG with no EXIF date, like a screenshot. Accepted while strict proof is off.
const UNDATED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const A11Y = ["wcag2a", "wcag2aa", "wcag21aa"];

const nav = (page: Page) => page.getByRole("navigation", { name: "App sections" });
async function tab(page: Page, name: "Friends" | "League" | "Tasks" | "Wins" | "Stats") {
  await nav(page).getByRole("button", { name }).click();
  await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`));
  await settle(page);
}
/** Wait for the tab's entrance animation so checks see final colours. */
async function settle(page: Page) {
  await page.locator(".tab-page").evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
}
async function signup(page: Page, name: string, suffix: number) {
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}
async function photo(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".task:not(.task-done)").first().click();
  await (await chooser).setFiles(file);
}
async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(A11Y).analyze();
  return r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) }));
}

test("two friends: league, any-photo check-in, wins, high-five, chat, themes, privacy", async ({ browser }) => {
  const [a, b, c] = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const [alice, bob, carol] = await Promise.all([a, b, c].map((ctx) => ctx.newPage()));
  const errors: string[] = [];
  for (const p of [alice, bob, carol]) p.on("pageerror", (e) => errors.push(e.message));
  const suffix = Date.now();
  try {
    await alice.goto("/login");
    await signup(alice, "Alice", suffix);
    await expect(alice.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    await alice.getByLabel("League name").fill("Lock in crew");
    await alice.locator("label.chip").nth(1).click(); // two more habits
    await alice.locator("label.chip").nth(2).click();
    await alice.getByRole("button", { name: "Create league", exact: true }).click();
    await expect(alice.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(nav(alice).getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
    const leagueUrl = await alice.evaluate(() => location.origin + location.pathname);

    // Invite lives behind the League tab's Invite button.
    await tab(alice, "League");
    await alice.getByRole("button", { name: "Invite", exact: true }).click();
    const invite = await alice.getByLabel("Invite link").inputValue();
    await alice.keyboard.press("Escape");

    await bob.goto(invite);
    await bob.getByRole("link", { name: "Continue", exact: true }).click();
    await signup(bob, "Bob", suffix);
    await bob.getByRole("button", { name: "Join league", exact: true }).click();
    await expect(bob.getByRole("heading", { name: "Tasks" })).toBeVisible();

    // Any photo counts: an undated PNG (screenshot-like) and the JPEG sample.
    await tab(alice, "Tasks");
    await photo(alice, { name: "screenshot.png", mimeType: "image/png", buffer: UNDATED_PNG });
    await expect(alice.locator(".task-done")).toHaveCount(1);
    const sample = await alice.request.get("/api/local/sample-photo");
    await photo(alice, { name: "sample.jpg", mimeType: "image/jpeg", buffer: await sample.body() });
    await expect(alice.locator(".task-done")).toHaveCount(2);
    await expect(alice.locator(".head-rank strong")).toHaveText("40");

    // Undo from the check-in's sheet.
    await alice.locator(".task-done").nth(1).click();
    await alice.getByRole("button", { name: "Undo this check-in" }).click();
    await expect(alice.locator(".task-done")).toHaveCount(1);

    // Bob sees Alice's photo on the Wins wall and opens it.
    await tab(bob, "Wins");
    await bob.reload();
    const tile = bob.locator(".win-tile").first();
    await expect(tile.locator("img")).toBeVisible();
    await tile.click();
    await expect(bob.getByRole("dialog", { name: /Alice's win/ }).locator("img")).toBeVisible();
    await bob.keyboard.press("Escape");

    // High-five from the League member sheet.
    await tab(bob, "League");
    await bob.locator(".member").filter({ hasText: "Alice" }).click();
    await bob.getByRole("button", { name: "High-five", exact: true }).click();
    await expect(bob.getByRole("button", { name: "High-five sent" })).toBeVisible();
    await bob.keyboard.press("Escape");

    // Friends + device-only chat that survives a reload.
    await tab(alice, "Friends");
    await expect(alice.locator(".chat-row").filter({ hasText: "Bob" })).toBeVisible();
    await alice.locator(".chat-main").filter({ hasText: "Bob" }).click();
    await alice.getByLabel("Message").fill("Gym at 6?");
    await alice.getByRole("button", { name: "Send" }).click();
    await expect(alice.locator(".bubble").filter({ hasText: "Gym at 6?" })).toBeVisible();
    await alice.reload();
    await expect(alice.locator(".chat-row").filter({ hasText: "You: Gym at 6?" })).toBeVisible();

    // Stats: hexagon, pillar sheet, numbers; theme persists across reloads.
    await tab(alice, "Stats");
    await expect(alice.getByRole("group", { name: /Pillars:/ })).toBeVisible();
    await alice.locator(".pillar-card").first().click();
    await expect(alice.getByRole("heading", { name: /Evolution/i })).toBeVisible();
    await alice.keyboard.press("Escape");
    await alice.getByRole("tab", { name: "Numbers" }).click();
    await expect(alice.getByText("All-time LP")).toBeVisible();
    await alice.getByRole("button", { name: "Appearance" }).click();
    await alice.getByRole("radio", { name: /Midnight/ }).click();
    await alice.reload();
    await expect(alice.locator("html")).toHaveAttribute("data-theme", "midnight");

    // Outsider gets a real 404.
    await carol.goto("/login");
    await signup(carol, "Carol", suffix);
    await expect(carol.getByRole("heading", { name: "Your leagues" })).toBeVisible();
    const outsider = await carol.goto(leagueUrl);
    expect(outsider?.status()).toBe(404);
    expect(new URL(carol.url()).pathname).toBe(new URL(leagueUrl).pathname);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([a, b, c].map((ctx) => ctx.close()));
  }
});

for (const width of [320, 390, 768, 1440]) {
  test(`every tab is accessible and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/login");
    await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
    for (const [name, subs] of [["Tasks", ["Daily", "Weekly"]], ["Friends", ["Chats", "Quick Add"]], ["League", ["Members", "Chat", "Ranks"]],
      ["Wins", []], ["Stats", ["Hexagon", "Numbers"]]] as const) {
      await tab(page, name);
      for (const sub of subs.length ? subs : [null]) {
        if (sub) { await page.getByRole("tab", { name: new RegExp(`^${sub}`) }).click(); await settle(page); }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}/${sub} overflows`).toBe(true);
        expect(await axe(page), `${name}/${sub}`).toEqual([]);
      }
    }
    await page.screenshot({ path: `artifacts/tabs-${width}.png`, fullPage: true });
  });
}

test("keyboard reaches the tab bar; reduced motion disables animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await nav(page).getByRole("button", { name: "Stats" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=stats/);
  expect(await page.locator(".tab-page").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
