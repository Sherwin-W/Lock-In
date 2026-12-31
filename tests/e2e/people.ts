import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
let n = 0;

export const goTab = (page: Page, name: string) => page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name }).click();
export async function demo(page: Page, who: "Alex" | "Sam") {
  await page.goto("/login");
  await page.getByRole("button", { name: `Try as ${who}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  return page.url().split("?")[0];
}
async function signup(page: Page, name: string) {
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email", { exact: true }).fill(`${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${n++}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}
/** Two new people in a new league of their own, so tests never step on the shared demo or each other. */
export async function twoFriends(browser: Browser, options: Parameters<Browser["newContext"]>[0] = PHONE) {
  const contexts: BrowserContext[] = await Promise.all([0, 1].map(() => browser.newContext({ baseURL: test.info().project.use.baseURL, ...options })));
  const [ana, ben] = await Promise.all(contexts.map((c) => c.newPage()));
  const errors: string[] = [];
  for (const p of [ana, ben]) p.on("pageerror", (e) => errors.push(e.message));
  await ana.goto("/login");
  await signup(ana, "Ana");
  await ana.getByLabel("League name").fill("Test crew");
  await ana.locator("label.chip").nth(1).click(); // three habits in all
  await ana.locator("label.chip").nth(2).click();
  await ana.getByRole("button", { name: "Create league", exact: true }).click();
  await expect(ana.getByRole("heading", { name: "Tasks" })).toBeVisible();
  const league = ana.url().split("?")[0];
  await goTab(ana, "League");
  await ana.getByRole("button", { name: "Invite", exact: true }).click();
  const invite = await ana.getByLabel("Invite link").inputValue();
  await ana.keyboard.press("Escape");
  await goTab(ana, "Tasks");
  await ben.goto(new URL(invite).pathname);
  await ben.getByRole("link", { name: "Continue", exact: true }).click();
  await signup(ben, "Ben");
  await ben.getByRole("button", { name: "Join league", exact: true }).click();
  await expect(ben.getByRole("heading", { name: "Tasks" })).toBeVisible();
  return { ana, ben, league, errors, close: () => Promise.all(contexts.map((c) => c.close())) };
}
/** Gives the signed-in person a plain picture. */
export async function givePicture(page: Page, colour: string) {
  const data = await page.evaluate((c) => { const k = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }); const x = k.getContext("2d")!; x.fillStyle = c; x.fillRect(0, 0, 512, 512); return k.toDataURL("image/jpeg").split(",")[1]; }, colour);
  const res = await page.request.post("/api/avatar", { data: Buffer.from(data, "base64"), headers: { "content-type": "image/jpeg" } });
  expect(res.ok()).toBe(true);
}
