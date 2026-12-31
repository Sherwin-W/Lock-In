import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";

// The demo friends' gardens are reset before each test, through the same
// local-only panel a person would use. Nothing else in the demo is touched.
type Pet = "body" | "mind" | "rest" | "craft" | "heart" | "grit";
const garden = (p: Page) => p.getByRole("dialog", { name: "My Garden" });
const banner = (p: Page) => p.getByRole("button", { name: /^My Garden\./ });
const pet = (p: Page, id: Pet) => p.locator(`.g-pet[data-pet="${id}"]`);
const hit = (p: Page, id: Pet) => pet(p, id).locator(".g-hit");

async function signIn(page: Page, who: "Alex" | "Sam") {
  await page.goto("/login");
  await page.getByRole("button", { name: `Try as ${who}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
}
async function enter(page: Page) {
  // On a slow machine the garden can take longer than one try to open; don't tap the (now covered) banner again.
  await expect(async () => {
    if (!(await garden(page).isVisible())) await banner(page).click({ timeout: 1000 });
    await expect(garden(page)).toBeVisible({ timeout: 1500 });
  }).toPass();
  await expect(page.locator(".g-pets:not(.waiting)")).toBeAttached();
}
async function panel(page: Page, work: (box: Locator) => Promise<void>) {
  const gear = garden(page).getByRole("button", { name: "Garden testing controls" });
  await gear.click();
  await work(garden(page).getByRole("region", { name: "Garden testing" }));
  await gear.click();
}
const dev = (page: Page, button: string, said: RegExp, on?: string) => panel(page, async (box) => {
  if (on) await box.getByRole("group", { name: "Pet" }).getByRole("button", { name: on, exact: true }).click();
  await box.getByRole("button", { name: button, exact: true }).click();
  await expect(box.getByRole("status")).toHaveText(said);
});
async function fresh(page: Page, who: "Alex" | "Sam" = "Alex") {
  await signIn(page, who); await enter(page);
  await dev(page, "Reset garden", /reset/i);
  const skip = garden(page).getByRole("button", { name: "Skip", exact: true });
  await expect(garden(page).locator(".g-pet[data-phase=idle]").first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
}
const at = (page: Page, x: number, y: number) => page.locator(".g-world").evaluate((el, [wx, wy]) => {
  const r = el.getBoundingClientRect(), s = r.width / 400; return { x: r.left + wx * s, y: r.top + wy * s };
}, [x, y]);
const PLACES = { kitchen: [104, 760], pond: [306, 745], nap: [200, 200], grass: [204, 560] } as const;
async function pickUp(page: Page, id: Pet) {
  const b = (await hit(page, id).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 12, b.y + b.height / 2 - 12, { steps: 3 });
  await expect(pet(page, id)).toHaveAttribute("data-phase", "held");
}
async function carry(page: Page, id: Pet, place: keyof typeof PLACES) {
  await pickUp(page, id);
  const to = await at(page, ...(PLACES[place] as unknown as [number, number]));
  await page.mouse.move(to.x, to.y, { steps: 12 });
  if (place !== "grass") await expect(page.locator(`[data-zone="${place}"]`)).toHaveClass("on");
  await page.mouse.up();
}
/** Read the real numbers off the pet's panel. */
async function meters(page: Page, id: Pet) {
  await hit(page, id).focus(); await page.keyboard.press("Enter");
  const box = page.locator(".g-panel");
  await expect(box).toBeVisible();
  const read = async (n: string) => Number(await box.locator(`.g-meters .m-${n} b`).textContent());
  const out = { food: await read("food"), water: await read("water"), energy: await read("energy"), happiness: await read("happiness") };
  await box.getByRole("button", { name: "Close" }).click();
  return out;
}
const idle = (page: Page, id: Pet) => expect(pet(page, id)).toHaveAttribute("data-phase", "idle");

test("the window on Tasks opens the garden, and back returns to the same Tasks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "Alex");
  await page.getByRole("tab", { name: /Weekly/ }).click();
  await page.evaluate(() => window.scrollTo(0, 60));
  await enter(page);
  await expect(page).toHaveURL(/garden=open/);
  await garden(page).getByRole("button", { name: "Back to Tasks" }).click();
  await expect(garden(page)).toBeHidden();
  await expect(page).not.toHaveURL(/garden=/);
  await expect(page.getByRole("tab", { name: /Weekly/ })).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => window.scrollY)).toBe(60);
  // The phone's own back gesture does the same, and a reload stays in the garden.
  await enter(page); await page.goBack(); await expect(garden(page)).toBeHidden();
  await enter(page); await page.reload(); await expect(garden(page)).toBeVisible();
  await garden(page).getByRole("button", { name: "Back to Tasks" }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  // Tasks itself still works, five tabs as before.
  await expect(page.getByRole("navigation", { name: "App sections" }).getByRole("button")).toHaveCount(5);
  await page.getByRole("tab", { name: /Daily/ }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});

test("feeding, drinking and sleeping by dragging, saved across a reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await expect(pet(page, "mind").locator(".g-bubble")).toBeVisible();
  expect((await meters(page, "mind")).food).toBe(17);

  await carry(page, "mind", "kitchen");
  await expect(pet(page, "mind")).toHaveAttribute("data-phase", "eating");
  await expect(garden(page).getByText("Scholar loved that.")).toBeVisible();
  await idle(page, "mind");
  expect(await meters(page, "mind")).toMatchObject({ food: 77, happiness: 64 });

  await carry(page, "heart", "pond");
  await expect(pet(page, "heart")).toHaveAttribute("data-phase", "drinking");
  await idle(page, "heart");
  expect(await meters(page, "heart")).toMatchObject({ water: 74, happiness: 58 });

  await carry(page, "grit", "nap");
  await expect(pet(page, "grit")).toHaveAttribute("data-asleep", "true");
  await page.reload();
  await expect(pet(page, "grit")).toHaveAttribute("data-asleep", "true");
  expect((await meters(page, "mind")).food).toBe(77);

  // Two sleepers, two beds.
  const [a, b] = await Promise.all([hit(page, "grit").boundingBox(), hit(page, "rest").boundingBox()]);
  expect(Math.abs(a!.x - b!.x) > 20 || Math.abs(a!.y - b!.y) > 20).toBe(true);
  // Wake one early.
  await hit(page, "grit").click();
  await page.getByRole("button", { name: "Wake up" }).click();
  await expect(pet(page, "grit")).not.toHaveAttribute("data-asleep", "true");
  await idle(page, "grit");
});

test("the buttons do exactly what dragging does, and a full pet says no", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await hit(page, "mind").focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Scholar" })).toBeVisible();
  await expect(page.locator(".g-panel")).toContainText("Mind · Form 3 of 5 · Lv 3");
  await expect(page.locator(".g-panel")).toContainText("11 more to Sage");
  await page.getByRole("button", { name: "Feed", exact: true }).click();
  await expect(pet(page, "mind")).toHaveAttribute("data-phase", "eating");
  await idle(page, "mind");
  expect(await meters(page, "mind")).toMatchObject({ food: 77, happiness: 64 });
  await carry(page, "mind", "kitchen"); // 77 is not full: tops up
  await expect(pet(page, "mind")).toHaveAttribute("data-phase", "eating");
  await idle(page, "mind");
  const before = await meters(page, "mind");
  expect(before.food).toBe(100);
  await carry(page, "mind", "kitchen");
  await expect(pet(page, "mind")).toHaveAttribute("data-phase", "refusing");
  await idle(page, "mind");
  expect(await meters(page, "mind")).toEqual(before);
});

test("missed drops, lost touches and meeting a friend change nothing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  const calls: string[] = [];
  const before = await meters(page, "mind");
  const home = (await hit(page, "mind").boundingBox())!;
  const nearHome = () => expect.poll(async () => { const b = (await hit(page, "mind").boundingBox())!; return Math.hypot(b.x - home.x, b.y - home.y); }).toBeLessThan(70);
  page.on("request", (r) => { if (r.method() === "POST" && (r.postData() ?? "").includes('"feed"')) calls.push(r.url()); });

  await carry(page, "mind", "grass");
  await idle(page, "mind"); await nearHome();

  for (const lose of [
    () => page.evaluate(() => window.dispatchEvent(new Event("blur"))),
    () => page.evaluate(() => window.dispatchEvent(new Event("orientationchange"))),
    () => hit(page, "mind").evaluate((el) => el.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true }))),
  ]) {
    await pickUp(page, "mind");
    const to = await at(page, 104, 760); await page.mouse.move(to.x, to.y, { steps: 6 });
    await lose();
    await expect(pet(page, "mind")).not.toHaveAttribute("data-phase", "held");
    await page.mouse.up();
    await idle(page, "mind"); await nearHome();
  }
  // Onto a friend: both cheer up for a moment, no numbers move.
  await pickUp(page, "mind");
  const friend = (await hit(page, "body").boundingBox())!;
  await page.mouse.move(friend.x + friend.width / 2, friend.y + friend.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(pet(page, "mind")).toHaveAttribute("data-phase", "greet");
  await idle(page, "mind"); await nearHome();
  expect(await meters(page, "mind")).toEqual(before);
  expect(calls).toEqual([]);
});

test("losing the connection keeps the pet safe and says so", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await context.setOffline(true);
  await carry(page, "mind", "kitchen");
  await expect(garden(page).getByRole("alert")).toContainText("nothing changed");
  await idle(page, "mind");
  await context.setOffline(false);
  expect((await meters(page, "mind")).food).toBe(17);
});

test("eggs, hatching and evolving follow the hexagon", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  const forms = async () => Object.fromEntries(await page.locator(".g-pet").evaluateAll((els) => els.map((e) => [(e as HTMLElement).dataset.pet, Number((e as HTMLElement).dataset.stage)])));
  expect(await forms()).toEqual({ body: 3, mind: 2, rest: 4, craft: 0, heart: 1, grit: 2 });
  await hit(page, "craft").click();
  await expect(page.locator(".g-panel")).toContainText("1 more to hatch");
  await expect(page.locator(".g-panel")).toContainText("Practise guitar or piano");
  await expect(page.getByRole("button", { name: "Feed", exact: true })).toHaveCount(0);
  await page.locator(".g-panel").getByRole("button", { name: "Close" }).click();

  // The real thing: checking in on Tasks earns the last point.
  await garden(page).getByRole("button", { name: "Back to Tasks" }).click();
  const lp = page.locator(".head-rank strong");
  const task = page.getByRole("button", { name: /^Make something/ });
  await expect(task).toBeVisible();
  if (!/done/.test((await task.getAttribute("aria-label"))!)) {
    const chooser = page.waitForEvent("filechooser");
    await task.click();
    await (await chooser).setFiles({ name: "p.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    await expect(page.getByRole("button", { name: "Make something, done" })).toBeVisible();
    const points = await lp.textContent();
    await enter(page);
    await expect(garden(page).getByText("Bolt hatched! Say hello to Tinker.")).toBeVisible();
    await expect(pet(page, "craft")).toHaveAttribute("data-stage", "1");
    await idle(page, "craft");
    expect(await meters(page, "craft")).toMatchObject({ food: 80, water: 80, energy: 100 });
    // Garden play is worth no LP.
    await carry(page, "craft", "kitchen"); await idle(page, "craft");
    await garden(page).getByRole("button", { name: "Back to Tasks" }).click();
    await expect(lp).toHaveText(points!);
    // Leave the demo as it was.
    await page.getByRole("button", { name: "Make something, done" }).click();
    await page.getByRole("button", { name: "Undo this check-in" }).click();
    await expect(page.getByRole("button", { name: "Make something, add a photo" })).toBeVisible();
  }
  await enter(page);
  await dev(page, "Hatch / evolve", /Growing/, "Mind");
  await expect(garden(page).getByText("Scholar grew into Sage!")).toBeVisible();
  await expect(pet(page, "mind")).toHaveAttribute("data-stage", "3");
  await idle(page, "mind");
  expect((await meters(page, "mind")).food).toBe(17); // same pet, same care
  await garden(page).getByRole("button", { name: "Back to Tasks" }).click();
  await page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name: "Stats" }).click();
  await expect(page.getByRole("button", { name: "Mind: Sage, level 4. Open evolution" })).toBeVisible();
});

test("time away is forgiving, and Alex and Sam keep separate gardens", async ({ browser }) => {
  const [a, s] = await Promise.all([0, 1].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const [alex, sam] = await Promise.all([a.newPage(), s.newPage()]);
  await fresh(alex); await fresh(sam, "Sam");
  await expect(pet(sam, "craft")).toHaveAttribute("data-stage", "4");
  expect((await meters(sam, "craft")).happiness).toBe(100);
  await garden(alex).getByRole("button", { name: "Garden testing controls" }).click();
  await garden(alex).getByRole("button", { name: "+5 days away" }).click();
  await garden(alex).getByRole("button", { name: "Garden testing controls" }).click();
  await expect(pet(alex, "mind")).toHaveAttribute("data-phase", "dormant");
  await idle(alex, "mind");
  const m = await meters(alex, "mind");
  expect(m).toMatchObject({ food: 40, energy: 100 });
  await expect(pet(alex, "mind")).toHaveAttribute("data-stage", "2");
  await sam.reload();
  await expect(sam.locator(".g-pets:not(.waiting)")).toBeAttached();
  await idle(sam, "craft");
  expect((await meters(sam, "craft")).happiness).toBe(100);
  await Promise.all([a.close(), s.close()]);
});

test("the introduction shows once", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await dev(page, "Show intro", /back/i);
  const intro = garden(page).getByRole("region", { name: /Welcome to your garden/ });
  await expect(intro).toBeVisible();
  await garden(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".g-places")).toHaveClass(/show/);
  await garden(page).getByRole("button", { name: "Next", exact: true }).click();
  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await garden(page).getByRole("button", { name: "Look around" }).click();
  await saved;
  await page.reload();
  await expect(page.locator(".g-pets:not(.waiting)")).toBeAttached();
  await idle(page, "body");
  await expect(garden(page).getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
});

test("fits, reads well and stays calm: phones, landscape, desktop, reduced motion", async ({ browser }) => {
  for (const [width, height] of [[375, 812], [390, 844], [430, 932], [844, 390], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: width === 430 ? "reduce" : "no-preference" });
    const page = await ctx.newPage();
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
    await fresh(page);
    await page.locator('[data-phase="idle"][data-pet="mind"]').waitFor({ state: "attached" });
    if (height > 500) for (const id of ["body", "mind", "rest", "craft", "heart", "grit"] as Pet[]) {
      const b = (await hit(page, id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(height);
      if (id !== "rest") expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await hit(page, "mind").focus(); await page.keyboard.press("Enter");
    await expect(page.locator(".g-panel")).toBeInViewport({ ratio: 1 });
    // Focus near an edge must not slide the garden sideways.
    expect(await page.locator(".garden").evaluate((el) => { el.scrollLeft = 40; el.scrollTop = 40; return [el.scrollLeft, el.scrollTop]; })).toEqual([0, 0]);
    await page.locator(".g-panel").evaluate((el) => Promise.all(el.getAnimations().map((x) => x.finished)));
    const axe = await new AxeBuilder({ page }).include(".garden").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => ({ id: v.id, at: v.nodes.map((n) => n.target) }))).toEqual([]);
    if (width === 430) expect(await page.locator(".garden").evaluate((el) => el.getAnimations({ subtree: true }).filter((x) => x.playState === "running" && x.effect?.getTiming().iterations === Infinity).length)).toBe(0);
    expect(errors).toEqual([]);
    await ctx.close();
  }
});
