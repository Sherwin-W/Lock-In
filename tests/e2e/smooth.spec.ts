import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name }).click();
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
}
const dot = (page: Page, pillar: string) => page.getByRole("button", { name: new RegExp(`^${pillar} score`) });
const tip = (page: Page) => page.locator(".hex-tip");
const settled = (page: Page) => page.waitForTimeout(800);

test("each dot on the hexagon opens a tooltip with its score", async ({ page }) => {
  await signIn(page); await nav(page, "Stats"); await settled(page);
  for (const name of ["Body", "Mind", "Rest", "Craft", "Heart", "Grit"]) {
    const points = (await dot(page, name).getAttribute("aria-label"))!.match(/(\d+) points/)![1];
    await dot(page, name).click();
    await expect(tip(page)).toHaveCount(1);
    await expect(tip(page)).toContainText(name);
    await expect(tip(page)).toContainText(new RegExp(`${points} points? · Lv \\d`));
    const box = (await page.locator(".hex-tip-box").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  const axe = await new AxeBuilder({ page }).include(".hex-wrap").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  // The same dot, somewhere else, or Escape closes it. Enter opens it.
  await dot(page, "Grit").click(); await expect(tip(page)).toHaveCount(0);
  await dot(page, "Body").click(); await page.getByRole("heading", { name: "Stats", exact: true }).click(); await expect(tip(page)).toHaveCount(0);
  await dot(page, "Body").focus(); await page.keyboard.press("Enter"); await expect(tip(page)).toContainText("Body");
  await page.keyboard.press("Escape"); await expect(tip(page)).toHaveCount(0);
  // Creatures and names still open their own sheets.
  await page.getByRole("button", { name: "What counts toward Body" }).first().click();
  await expect(page.getByRole("heading", { name: "What counts: Body" })).toBeVisible();
});

test("bars and views slide instead of jumping", async ({ page }) => {
  await signIn(page); await nav(page, "Stats"); await settled(page);
  /** Open a view, scroll to an element, and collect every size it had on the way in. */
  const sizes = (click: string, target: string, side: "width" | "height") => page.evaluate(async ([c, t, s]) => {
    [...document.querySelectorAll<HTMLElement>("[role=tab]")].find((b) => b.textContent === c)!.click();
    const seen = new Set<number>(), end = performance.now() + 900;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      const el = document.querySelector(t); if (el && !seen.size) el.parentElement!.scrollIntoView({ block: "center" });
      if (el) seen.add(Math.round(parseFloat(getComputedStyle(el)[s as "width"])));
    }
    return [...seen];
  }, [click, target, side] as const);
  const bars = await sizes("Numbers", ".bar-now", "height");
  expect(bars.length).toBeGreaterThan(6);
  expect(Math.max(...bars)).toBe(bars.at(-1));
  expect((await sizes("Hexagon", ".mini-track > span", "width")).length).toBeGreaterThan(5);
  await page.evaluate(() => window.scrollTo(0, 0));
  const thumb = () => page.locator(".seg-thumb").evaluate((el) => el.getBoundingClientRect().x);
  const at = await thumb();
  await page.getByRole("tab", { name: "Numbers" }).click(); await settled(page);
  expect(await thumb()).toBeGreaterThan(at + 150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("one request that never answers doesn't freeze the rest of the app", async ({ page }) => {
  await signIn(page); await page.waitForTimeout(800);
  await page.route("**/api/data/stats**", () => { /* never answers */ });
  await nav(page, "Stats");
  await page.getByRole("tab", { name: "Calendar" }).click();
  await expect(page.locator(".cal-grid")).toHaveAttribute("aria-busy", "false", { timeout: 6000 });
  await nav(page, "Friends"); await expect(page.getByRole("heading", { name: "Friends", exact: true })).toBeVisible();
});

test("a calendar that can't load says so and can be tried again", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/data/calendar**", (r) => r.abort());
  await nav(page, "Stats"); await page.getByRole("tab", { name: "Calendar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't load your calendar" })).toBeVisible();
  await page.unroute("**/api/data/calendar**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".cal-day.today")).toHaveAttribute("aria-label", /./);
  // Coming back shows it at once.
  await page.getByRole("tab", { name: "Numbers" }).click(); await page.getByRole("tab", { name: "Calendar" }).click();
  await expect(page.locator(".cal-day.skeleton")).toHaveCount(0, { timeout: 50 });
});

test("inbox items for this league go where they say", async ({ page }) => {
  await signIn(page);
  const league = page.url().match(/league\/([0-9a-f-]+)/)![1];
  await page.route("**/api/data/activity?**", (r) => r.fulfill({ json: { ok: true, data: { seen_at: null, unread: 0, items: [
    { kind: "thumbs", at: new Date().toISOString(), league_id: league, league_name: "Demo", actor_id: null, actor_name: null, habit_label: "Gym", checkin_id: null, up: 1, down: 0, emoji: null, unread: false }] } } }));
  await page.reload();
  await page.getByRole("button", { name: /^Activity/ }).click();
  await page.getByRole("link", { name: /Your Gym photo/ }).click();
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: /^Wins/ })).toBeInViewport();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("background reads are private", async ({ request, page }) => {
  for (const name of ["stats?league=x", "chats", "activity", "friends"]) {
    const res = await request.get(`/api/data/${name}`);
    expect(res.headers()["cache-control"]).toContain("no-store");
    expect(await res.json()).toMatchObject({ ok: false });
    expect(res.status()).toBe(401);
  }
  await signIn(page);
  expect((await page.request.get("/api/data/toString")).status()).toBe(404);
  expect((await page.request.get("/api/data/chat-read")).status()).toBe(404); // changes are never GET
  expect((await page.request.post("/api/data/activity-seen", { form: { a: "1" } })).status()).toBe(415);
});
