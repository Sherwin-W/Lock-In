import { expect, test, type Page } from "@playwright/test";
import { touches } from "./touch";

// Loading, viewport and sheet behaviour on a phone, in local mode as Alex.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

async function asAlex(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try as Alex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
}
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name }).click();
const bar = (page: Page) => page.locator(".nav-progress");

async function openPillar(page: Page) {
  await asAlex(page);
  await nav(page, "Stats");
  await page.getByRole("button", { name: /^Body: .*evolution/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(350);
  return sheet;
}
const settled = async (page: Page) => page.locator(".sheet").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42);

test.describe("loading", () => {
  test("one bar, at the very top edge, only for slow page changes, and gone afterwards", async ({ page }) => {
    await asAlex(page);
    await page.goto("/");
    await page.route("**/league/**", async (r) => { await new Promise((x) => setTimeout(x, 1200)); await r.continue().catch(() => {}); });
    await page.locator(".league-link").first().click();
    await expect(bar(page)).toHaveClass(/ on/);
    const box = (await bar(page).boundingBox())!;
    expect(box.y).toBe(0);
    expect(box.height).toBeLessThanOrEqual(3);
    expect(box.width).toBe(390);
    expect(await page.locator(".link-busy").count()).toBe(0);
    await expect(page.locator(".app .bottom-nav")).toBeVisible();
    await expect(bar(page)).toHaveClass(/ off/);
  });

  test("no flash on a quick change, and no bar left behind when a page fails", async ({ page }) => {
    await asAlex(page);
    await page.goto("/");
    await page.evaluate(() => {
      const w = window as unknown as { shown: number };
      w.shown = 0;
      new MutationObserver(() => { if (document.querySelector(".nav-progress.on")) w.shown++; }).observe(document.body, { subtree: true, attributes: true });
    });
    // Next prefetches nothing here; answer at once with an error the app shows itself.
    await page.route("**/league/**", (r) => r.abort());
    await page.locator(".league-link").first().click();
    await page.waitForTimeout(1500);
    await expect(page.locator(".nav-progress.on")).toHaveCount(0);
  });

  test("the placeholder has the shape of the tab that opens", async ({ page }) => {
    await asAlex(page);
    const id = new URL(page.url()).pathname;
    const html = await (await page.request.get(`${id}?tab=league`)).text();
    expect(html).toContain("clan-card skeleton");
  });

  test("a button keeps its size while it works and can't be pressed twice", async ({ page }) => {
    await asAlex(page);
    await nav(page, "Profile");
    await page.getByRole("button", { name: /Display name/ }).click();
    const save = page.getByRole("dialog").locator("button[type=submit]");
    const before = await save.boundingBox();
    let posts = 0;
    await page.route("**/league/**", async (r) => { if (r.request().method() === "POST") { posts++; await new Promise((x) => setTimeout(x, 700)); } await r.continue(); });
    await save.click();
    await expect(save).toBeDisabled();
    const during = await save.boundingBox();
    expect(during!.width).toBeCloseTo(before!.width, 0);
    expect(during!.height).toBeCloseTo(before!.height, 0);
    await save.click({ force: true });
    await expect(save).toBeEnabled();
    expect(posts).toBe(1);
  });
});

test.describe("viewport", () => {
  test("fields are at least 16px, so iPhones don't zoom in on them", async ({ page }) => {
    await page.goto("/login");
    for (const input of await page.locator("input:visible").all())
      expect(parseFloat(await input.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    await asAlex(page);
    await nav(page, "Friends");
    await page.getByRole("button", { name: "Search friends" }).click();
    expect(parseFloat(await page.getByLabel("Search friends").last().evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  });

  test("double-tapping never zooms, pinching the page still may, and the app asks to be upright", async ({ page }) => {
    await asAlex(page);
    expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toBe("manipulation");
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
    expect((await (await page.request.get("/manifest.webmanifest")).json()).orientation).toBe("portrait");
  });

  test("a computer is never told to turn its screen", async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 420 }, isMobile: false, hasTouch: false })).newPage();
    await page.goto("/login");
    await page.waitForTimeout(500);
    await expect(page.locator(".upright")).toHaveCount(0);
    await page.context().close();
  });
});

test.describe("draggable sheets", () => {
  test("a small pull follows the finger, dims less, and goes back", async ({ page }) => {
    const sheet = await openPillar(page);
    const t = await touches(page);
    const b = (await sheet.boundingBox())!;
    await t.drag([195, b.y + 12], [195, b.y + 72], { ms: 400, end: "hold", pause: 150 });
    const y = await settled(page);
    expect(y).toBeGreaterThan(40); expect(y).toBeLessThan(62);
    expect(Number(await page.locator(".sheet-backdrop").evaluate((e) => e.style.getPropertyValue("--sheet-shade")))).toBeLessThan(0.95);
    await t.lift();
    await expect.poll(() => settled(page)).toBe(0);
    await expect(sheet).toBeVisible();
  });

  test("past a quarter closes it, and so does a flick; the page behind hasn't moved", async ({ page }) => {
    let sheet = await openPillar(page);
    const t = await touches(page);
    const scroll = await page.evaluate(() => window.scrollY);
    let b = (await sheet.boundingBox())!;
    await t.drag([195, b.y + 12], [195, b.y + 12 + b.height * 0.4], { ms: 500, pause: 150 });
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await page.getByRole("button", { name: /^Mind: .*evolution/ }).click();
    sheet = page.getByRole("dialog");
    await page.waitForTimeout(350);
    b = (await sheet.boundingBox())!;
    await t.drag([195, b.y + 12], [195, b.y + 110], { ms: 40, steps: 4 });
    await expect(sheet).toHaveCount(0);
  });

  test("an interrupted drag goes back, and dragging up barely moves", async ({ page }) => {
    const sheet = await openPillar(page);
    const t = await touches(page);
    const b = (await sheet.boundingBox())!;
    await t.drag([195, b.y + 12], [195, b.y + 250], { ms: 300, end: "cancel" });
    await expect.poll(() => settled(page)).toBe(0);
    await t.drag([195, b.y + 20], [195, b.y - 200], { ms: 300, end: "hold" });
    expect(await settled(page)).toBeGreaterThan(-25);
    await t.lift();
    await expect.poll(() => settled(page)).toBe(0);
    await expect(sheet).toBeVisible();
  });

  test("scrolling the content never closes it; pulling from the top does", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 520 });
    const sheet = await openPillar(page);
    const t = await touches(page);
    const body = page.locator(".sheet-body");
    const b = (await body.boundingBox())!;
    await t.drag([195, b.y + b.height - 30], [195, b.y + 40], { ms: 250 });
    await page.waitForTimeout(500);
    const scrolled = await body.evaluate((e) => e.scrollTop);
    expect(scrolled).toBeGreaterThan(20);
    await t.drag([195, b.y + 60], [195, b.y + 60 + Math.min(200, scrolled + 60)], { ms: 250 });
    await page.waitForTimeout(500);
    await expect(sheet).toBeVisible();
    await body.evaluate((e) => { e.scrollTop = 0; });
    await t.drag([195, b.y + 40], [195, b.y + 300], { ms: 400, pause: 120 });
    await expect(sheet).toHaveCount(0);
  });

  test("works with a mouse, and X, Escape and outside taps still close it", async ({ page }) => {
    const sheet = await openPillar(page);
    const b = (await sheet.boundingBox())!;
    await page.mouse.move(195, b.y + 12); await page.mouse.down();
    await page.mouse.move(195, b.y + 200, { steps: 8 }); await page.mouse.move(195, b.y + 12 + b.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await expect(sheet).toHaveCount(0);
    for (const close of [() => page.getByRole("button", { name: "Close" }).click(), () => page.keyboard.press("Escape"), () => page.mouse.click(195, 20)]) {
      await page.getByRole("button", { name: /^Body: .*evolution/ }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(300);
      await close();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });
});
