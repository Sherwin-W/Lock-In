import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { demo, givePicture, goTab, PHONE, twoFriends } from "./people";
import { touches } from "./touch";

const chatButton = (p: Page) => p.locator(".clan-chat");
const box = (p: Page) => p.getByRole("textbox", { name: "Message" });
async function say(p: Page, text: string) {
  await box(p).fill(text);
  await p.getByRole("button", { name: "Send" }).click();
  await expect(p.locator(".bubble-row.mine:not(.pending)").filter({ hasText: text })).toBeVisible();
}
const back = (p: Page) => p.getByRole("button", { name: "Back", exact: true }).click();
async function axe(page: Page, label: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), label).toEqual([]);
}

test("a picture opens full screen; a name opens the profile; never both", async ({ browser }) => {
  const { ana, ben, league, errors, close } = await twoFriends(browser);
  try {
    await givePicture(ben, "#2850dc");
    await ana.goto(`${league}?tab=league`);
    const viewer = ana.getByRole("dialog", { name: "Ben's profile picture" }), sheet = ana.getByRole("dialog", { name: "Ben", exact: true });
    const image = viewer.locator("img"), finger = await touches(ana);
    const scale = () => image.evaluate((e) => new DOMMatrix(getComputedStyle(e.parentElement!).transform).a);
    const open = async () => { await ana.locator(".member").getByRole("button", { name: "Ben's picture" }).tap(); await expect(viewer).toBeVisible(); await ana.waitForTimeout(300); };

    await open();
    await expect(sheet).toHaveCount(0);
    expect(await image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(512);
    await axe(ana, "picture viewer");
    const r = (await image.boundingBox())!, middle: [number, number] = [r.x + r.width / 2, r.y + r.height / 2];
    // Pinch in, then a downward drag moves the picture instead of closing it.
    await finger.pinch(middle, 80, 240);
    expect(await scale()).toBeGreaterThan(2);
    await finger.drag(middle, [middle[0], middle[1] + 260]);
    await expect(viewer).toBeVisible();
    // Double tap back to normal, and in again.
    await finger.tap(middle); await finger.tap(middle);
    await expect.poll(scale).toBe(1);
    await finger.tap(middle); await finger.tap(middle);
    await expect.poll(scale).toBeGreaterThan(1.5);
    await finger.tap(middle); await finger.tap(middle);
    await expect.poll(scale).toBe(1);
    // A little pull comes back; a real one closes.
    await finger.drag(middle, [middle[0], middle[1] + 40], { ms: 500 });
    await ana.waitForTimeout(300); await expect(viewer).toBeVisible();
    await finger.drag(middle, [middle[0], middle[1] + 320]);
    await expect(viewer).toHaveCount(0);

    for (const how of ["Escape", "outside", "button"]) {
      await open();
      if (how === "Escape") await ana.keyboard.press("Escape");
      else if (how === "outside") await finger.tap([195, 760]);
      else await viewer.getByRole("button", { name: "Close picture" }).dispatchEvent("click");
      await expect(viewer, how).toHaveCount(0);
    }
    await open();
    await viewer.getByRole("button", { name: "View profile" }).tap();
    await expect(viewer).toHaveCount(0); await expect(sheet).toBeVisible();
    await ana.keyboard.press("Escape"); await expect(sheet).toHaveCount(0);

    await ana.locator(".member").filter({ hasText: "Ben" }).locator(".member-main").tap();
    await expect(sheet).toBeVisible(); await expect(viewer).toHaveCount(0);
    await axe(ana, "profile sheet");
    // Message goes to the right chat; its header shows the same person.
    await sheet.getByRole("button", { name: "Message" }).tap();
    await expect(ana.getByRole("dialog", { name: "Chat with Ben" })).toBeVisible();
    await ana.locator(".chat-head").getByRole("button", { name: "Ben's picture" }).tap();
    await expect(viewer).toBeVisible();
    await ana.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0); await expect(ana.getByRole("dialog", { name: "Chat with Ben" })).toBeVisible();

    // Ana has no picture: Ben's tap on her initial opens her profile, on every screen.
    await goTab(ben, "League");
    await ben.locator(".member").getByRole("button", { name: "Ana's profile" }).tap();
    await expect(ben.getByRole("dialog", { name: "Ana", exact: true })).toBeVisible();
    await ben.keyboard.press("Escape");
    // Yourself: no message, high-five or remove.
    await ben.locator(".member.me .member-main").tap();
    const self = ben.getByRole("dialog", { name: "Ben", exact: true });
    await expect(self.getByRole("button", { name: "Open your profile" })).toBeVisible();
    await expect(self.getByRole("button", { name: /Message|High-five|Remove/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test("League is Overview and Ranks, with Chat and Invite in the header", async ({ browser }) => {
  const { ana, ben, league, errors, close } = await twoFriends(browser);
  try {
    for (const width of [320, 375, 390, 430]) {
      await ana.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await ana.goto(`${league}?tab=league`);
      await expect(ana.getByRole("tab")).toHaveText(["Overview", "Ranks"]);
      const chat = (await chatButton(ana).boundingBox())!, invite = (await ana.getByRole("button", { name: "Invite", exact: true }).boundingBox())!;
      expect(chat.x + chat.width).toBeLessThanOrEqual(invite.x);
      expect(Math.min(chat.height, invite.height, chat.width, invite.width)).toBeGreaterThanOrEqual(44);
      expect(await ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px`).toBe(true);
    }
    await ana.setViewportSize(PHONE.viewport);
    await expect(ana.getByRole("heading", { name: "Members" })).toBeVisible();
    await expect(ana.getByText("No wins yet.", { exact: false })).toBeVisible();
    await ana.locator(".story").filter({ hasText: "Ben" }).tap();
    await expect(ana.getByText("Nothing from Ben in the last 7 days.")).toBeVisible();
    await expect(ana.locator(".story").filter({ hasText: "Ben" })).toHaveAttribute("aria-pressed", "true");
    await ana.getByRole("tab", { name: "Ranks" }).tap();
    await expect(ana.getByRole("heading", { name: "Crest ladder" })).toBeVisible();
    await ana.getByRole("button", { name: "Invite", exact: true }).tap();
    await expect(ana.getByLabel("Invite link")).toBeVisible();
    await ana.keyboard.press("Escape");
    // Only the host can invite.
    await goTab(ben, "League");
    await expect(chatButton(ben)).toBeVisible();
    await expect(ben.getByRole("button", { name: "Invite", exact: true })).toHaveCount(0);
    // Old addresses.
    for (const old of ["wins", "members", "ranks"]) { await ana.goto(`${league}?tab=${old}`); await expect(ana.getByRole("tab", { name: "Overview" })).toBeVisible(); }
    await ana.goto(`${league}?tab=chat`);
    await expect(ana.getByRole("dialog", { name: "Chat with Test crew" })).toBeVisible();

    // A chat covers the page and gives it back where it was; the phone's back button works too.
    await ana.goto(`${league}?tab=league`);
    await expect(ana.getByText("No wins yet.", { exact: false })).toBeVisible();
    await expect.poll(() => ana.evaluate(() => { window.scrollTo({ top: 150, behavior: "instant" }); return scrollY; })).toBe(150);
    for (const how of ["button", "phone"]) {
      await chatButton(ana).tap();
      await expect(ana.getByRole("dialog", { name: "Chat with Test crew" })).toBeVisible();
      const at = await ana.evaluate(() => scrollY); // after the tap: reaching the button may itself scroll
      expect(at).toBeGreaterThan(0);
      if (how === "button") await back(ana); else await ana.goBack();
      await expect(ana.getByRole("dialog")).toHaveCount(0);
      await ana.waitForTimeout(300);
      expect(await ana.evaluate(() => scrollY)).toBe(at);
      await expect(ana).toHaveURL(/tab=league$/);
    }
    // A link to a group chat opens it over League.
    await chatButton(ana).tap();
    await say(ana, "Hello");
    const id = new URL(ana.url()).searchParams.get("chat");
    const known = id !== "open" ? id : (await (await ana.request.get("/api/data/chats")).json()).data.find((c: { kind: string }) => c.kind === "league").conversation_id;
    await ana.goto(`/chat/${known}`);
    await expect(ana).toHaveURL(/tab=league/);
    await expect(ana.getByRole("dialog", { name: "Chat with Test crew" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test("the unread badge counts what you haven't seen, everywhere", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ana, ben, league, errors, close } = await twoFriends(browser);
  const second = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...PHONE, storageState: await ben.context().storageState() });
  try {
    await goTab(ben, "League");
    await expect(ben.locator(".unread-badge")).toHaveCount(0);
    await goTab(ana, "League");
    await chatButton(ana).tap();
    for (let i = 1; i <= 3; i++) await say(ana, `Message ${i}`);
    await expect(chatButton(ben)).toHaveAccessibleName("Chat, 3 unread", { timeout: 15_000 });
    await expect(ben.locator(".unread-badge")).toHaveText("3");
    // Looking at League, or loading it again, is not reading.
    await ben.reload();
    await expect(chatButton(ben)).toHaveAccessibleName("Chat, 3 unread");
    // Your own never count.
    await back(ana); await ana.reload();
    await expect(chatButton(ana)).toHaveAccessibleName("Chat");
    // Read on one device, read on the other.
    const tablet = await second.newPage();
    await tablet.goto(`${league}?tab=league`);
    await expect(chatButton(tablet)).toHaveAccessibleName("Chat, 3 unread");
    await chatButton(ben).tap();
    await expect(ben.locator(".bubble").filter({ hasText: "Message 3" })).toBeInViewport();
    await back(ben);
    await expect(chatButton(ben)).toHaveAccessibleName("Chat");
    await expect(chatButton(tablet)).toHaveAccessibleName("Chat", { timeout: 15_000 });

    // Reading older messages: a new one stays unread until Ben goes down to it.
    await chatButton(ana).tap();
    for (let i = 4; i <= 16; i++) await say(ana, `Message ${i}`);
    await chatButton(ben).tap();
    await expect(ben.locator(".bubble").filter({ hasText: "Message 16" })).toBeInViewport();
    await ben.locator(".chat-body").evaluate((e) => { e.scrollTop = 0; });
    await expect(chatButton(tablet)).toHaveAccessibleName("Chat", { timeout: 15_000 });
    await say(ana, "The new one");
    await expect(ben.getByRole("button", { name: "New messages" })).toBeVisible({ timeout: 15_000 });
    await expect(chatButton(tablet)).toHaveAccessibleName("Chat, 1 unread", { timeout: 15_000 });
    await ben.getByRole("button", { name: "New messages" }).tap();
    await expect(ben.locator(".bubble").filter({ hasText: "The new one" })).toBeInViewport();
    await expect(chatButton(tablet)).toHaveAccessibleName("Chat", { timeout: 15_000 });
    // Connection gone and back: it catches up by itself.
    await second.setOffline(true);
    await say(ana, "While you were out");
    await second.setOffline(false);
    await tablet.evaluate(() => window.dispatchEvent(new Event("online")));
    await back(ben);
    await expect(chatButton(tablet)).not.toHaveAccessibleName("nothing");
    expect(errors).toEqual([]);
  } finally { await second.close(); await close(); }
});

test("a busy league: leaders and you, paging, 99+, and few small requests", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE.viewport);
  await demo(page, "Sam");
  await page.goto("/demo/social");
  await page.getByRole("button", { name: "Open the big league" }).click();
  await expect(page.getByRole("heading", { name: "The big wins club" })).toBeVisible({ timeout: 60_000 });
  // Top five, then you, then everyone on request.
  await expect(page.locator(".member.me")).toHaveCount(1);
  expect(await page.locator(".members-panel .member").count()).toBeLessThanOrEqual(6);
  await page.getByRole("button", { name: "View all 12 members" }).click();
  await expect(page.getByRole("dialog", { name: "12 members" }).locator(".member")).toHaveCount(12);
  await page.keyboard.press("Escape");

  // From a cold start, count what the gallery downloads.
  // Straight from Chrome's network layer, so what its cache answers doesn't count.
  const files: { url: string; bytes: number; type: string }[] = [], signed: string[] = [];
  const net = await page.context().newCDPSession(page), asked = new Map<string, { url: string; type: string }>();
  const big = page.url();
  await page.goto("about:blank");
  await net.send("Network.enable"); await net.send("Network.clearBrowserCache");
  net.on("Network.responseReceived", ({ requestId, response: r }) => {
    if (/\/api\/data\/(wins|media)/.test(r.url)) signed.push(r.url);
    if (r.url.includes("/api/local/proof") && !r.fromDiskCache) asked.set(requestId, { url: r.url, type: r.mimeType });
  });
  net.on("Network.requestServedFromCache", ({ requestId }) => { asked.delete(requestId); });
  net.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => { const a = asked.get(requestId); if (a) files.push({ ...a, bytes: encodedDataLength }); });
  await page.goto(big);
  await expect(page.locator(".win-tile")).not.toHaveCount(0);
  await page.evaluate(() => document.getElementById("wins")!.scrollIntoView());
  await expect.poll(() => page.locator(".win-tile img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(400);
  await page.waitForTimeout(1000);
  const first = files.length, bytes = files.reduce((n, f) => n + f.bytes, 0);
  test.info().annotations.push({ type: "gallery, first screen", description: `${first} files, ${Math.round(bytes / 1024)} KB, ${signed.length} data requests` });
  console.log(`GALLERY first screen: ${first} files, ${Math.round(bytes / 1024)} KB, ${signed.length} data requests`);
  expect(files.every((f) => f.type === "image/jpeg")).toBe(true); // posters only, never a video
  expect(bytes).toBeLessThan(700 * 1024);
  // More on scroll, then to the end. Nothing is fetched twice.
  await expect(async () => { await page.mouse.wheel(0, 3000); expect(await page.locator(".win-tile").count()).toBeGreaterThan(60); }).toPass({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  console.log(`GALLERY scrolled: ${files.length} files, ${Math.round(files.reduce((n, f) => n + f.bytes, 0) / 1024)} KB, ${signed.length} data requests`);
  expect(files.map((f) => f.url).filter((u, i, all) => all.indexOf(u) !== i)).toEqual([]);
  // Coming back, and a background refresh, download nothing again.
  const before = files.length;
  await goTab(page, "Stats"); await goTab(page, "League");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(1500);
  expect(new Set(files.map((f) => f.url)).size).toBe(files.length);
  expect(files.length - before).toBeLessThanOrEqual(3);

  await page.goto("/demo/social");
  await page.getByRole("button", { name: "120 messages" }).click();
  await expect(page.locator(".unread-badge")).toHaveText("99+", { timeout: 15_000 });
  await axe(page, "overview with unread");
  await chatButton(page).click();
  await expect(page.locator(".bubble").last()).toBeInViewport();
  await back(page);
  await expect(chatButton(page)).toHaveAccessibleName("Chat", { timeout: 15_000 });
});

test("test data page needs the local demo's own people", async ({ browser }) => {
  const { ana, close } = await twoFriends(browser);
  try { expect((await ana.goto("/demo/social"))!.status()).toBe(404); } finally { await close(); }
});
