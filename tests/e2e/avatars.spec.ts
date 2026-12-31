import AxeBuilder from "@axe-core/playwright";
import { chromium, devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// Profile pictures in local mode. Alex and Sam get back whatever pictures they
// had before, so running this doesn't disturb the demo.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const RED = [220, 40, 40], GREEN = [40, 160, 60], BLUE = [40, 80, 220], YELLOW = [240, 200, 40];
type File = { name: string; mimeType: string; buffer: Buffer };

/** Encode an image in the page: four coloured quarters (or one colour), clockwise from top left. */
async function image(page: Page, width: number, height: number, colors: number[][], type = "image/png"): Promise<File> {
  const data = await page.evaluate(([w, h, c, t]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const ctx = canvas.getContext("2d")!;
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], i) => {
      ctx.fillStyle = `rgb(${c[i % c.length].join()})`;
      ctx.fillRect((x * w) / 2, (y * h) / 2, w / 2, h / 2);
    });
    return canvas.toDataURL(t, 0.95).split(",")[1];
  }, [width, height, colors, type] as const);
  return { name: "photo", mimeType: type, buffer: Buffer.from(data, "base64") };
}

/** Add what a phone writes: "turn me a quarter clockwise" and a location. */
function asPhonePhoto(jpeg: File): File {
  const tiff = Buffer.alloc(26);
  tiff.write("MM"); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4); tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10); tiff.writeUInt16BE(3, 12); tiff.writeUInt32BE(1, 14); tiff.writeUInt16BE(6, 18);
  const body = Buffer.concat([Buffer.from("Exif\0\0"), tiff, Buffer.from("GPS-SECRET")]);
  const head = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]);
  return { ...jpeg, buffer: Buffer.concat([jpeg.buffer.subarray(0, 2), head, body, jpeg.buffer.subarray(2)]) };
}

const mine = (page: Page) => page.getByRole("button", { name: /profile picture$/ });
const myImg = (page: Page) => page.locator(".photo-button img");
const editor = (page: Page) => page.getByRole("dialog", { name: "Move and zoom" });
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "App sections" }).getByRole("button", { name }).click();

async function demo(page: Page, who: "Alex" | "Sam") {
  await page.goto("/login");
  await page.getByRole("button", { name: `Try as ${who}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await tab(page, "Profile");
  await expect(mine(page)).toBeVisible();
}
async function library(page: Page, file: File) {
  await mine(page).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose from Library" }).click();
  await (await chooser).setFiles(file);
}
async function setPicture(page: Page, file: File) {
  await library(page, file);
  await editor(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your picture is saved" })).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
}
async function clearPicture(page: Page) {
  await mine(page).click();
  await page.getByRole("button", { name: "Remove Photo" }).click();
  await page.getByRole("button", { name: "Remove picture" }).click();
  await expect(myImg(page)).toHaveCount(0);
}

/** Colours at points (0..1) of a loaded <img> or <canvas>. */
const colours = (page: Page, selector: string, points: number[][]) => page.locator(selector).first().evaluate(async (el, pts) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 100, height: 100 });
  const ctx = canvas.getContext("2d")!;
  if (el instanceof HTMLImageElement) await el.decode();
  ctx.drawImage(el as HTMLImageElement, 0, 0, 100, 100);
  return pts.map(([x, y]) => [...ctx.getImageData(x * 100, y * 100, 1, 1).data.slice(0, 3)]);
}, points);
function near(actual: number[][], wanted: number[][], within = 28) {
  actual.forEach((c, i) => c.forEach((v, j) => expect(Math.abs(v - wanted[i][j]), `point ${i}: ${c} vs ${wanted[i]}`).toBeLessThanOrEqual(within)));
}
/** Everyone's visible picture on this screen has this colour in the middle. */
const pictureOf = async (page: Page, scope: string, colour: number[]) => {
  const img = `${scope} .avatar-img`;
  await expect(page.locator(img).first()).toHaveCSS("opacity", "1");
  near(await colours(page, img, [[0.5, 0.5]]), [colour]);
};

const ME = ".photo-button";
async function saved(page: Page) {
  const src = await myImg(page).getAttribute("src");
  const res = await page.request.get(src!);
  return { src: src!, type: res.headers()["content-type"], cache: res.headers()["cache-control"], body: await res.body() };
}

/** Remember a demo friend's picture and return a function that puts it back. */
async function keepPicture(page: Page) {
  const before = (await myImg(page).count()) ? await saved(page) : null;
  return async () => {
    if (before) await page.request.post("/api/avatar", { data: before.body, headers: { "content-type": before.type } });
    else await page.request.delete("/api/avatar");
  };
}
let suffix = 0;
async function newPerson(browser: Browser, options: Parameters<Browser["newContext"]>[0] = PHONE) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...options });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Display name").fill("Robin");
  await page.getByLabel("Email", { exact: true }).fill(`robin-${Date.now()}-${test.info().workerIndex}-${suffix++}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("local-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(mine(page)).toBeVisible(); // the home page has the control too
  return { context, page };
}
const closing = (...contexts: BrowserContext[]) => Promise.all(contexts.map((c) => c.close()));

test("Alex and Sam: upload, see each other everywhere, replace, switch, remove", async ({ browser }) => {
  const [a, s] = await Promise.all([0, 1].map(() => browser.newContext(PHONE)));
  const [alex, sam] = await Promise.all([a, s].map((c) => c.newPage()));
  const errors: string[] = [];
  for (const p of [alex, sam]) p.on("pageerror", (e) => errors.push(e.message));
  await demo(alex, "Alex"); await demo(sam, "Sam");
  const restore = [await keepPicture(alex), await keepPicture(sam)];
  try {
    for (const p of [alex, sam]) if (await myImg(p).count()) await clearPicture(p);
    await expect(mine(alex)).toHaveText("A"); // initial

    await setPicture(alex, await image(alex, 900, 700, [RED]));
    await setPicture(sam, await image(sam, 700, 900, [BLUE], "image/webp"));
    await pictureOf(alex, ME, RED); await pictureOf(sam, ME, BLUE); // no reload needed
    for (const p of [alex, sam]) { await p.reload(); await tab(p, "Profile"); }
    await pictureOf(alex, ME, RED); await pictureOf(sam, ME, BLUE);

    // Alex, looking for Sam.
    await tab(alex, "Friends");
    await pictureOf(alex, '.chat-row:has([aria-label="Sam\'s picture"])', BLUE);
    await alex.getByRole("button", { name: "Search friends" }).click();
    await alex.getByRole("textbox", { name: "Search friends" }).fill("sa");
    await pictureOf(alex, '.chat-row:has([aria-label="Sam\'s picture"])', BLUE);
    await alex.getByRole("button", { name: "Sam's picture" }).click();
    await expect(alex.getByRole("dialog", { name: "Sam's profile picture" })).toBeVisible();
    near(await colours(alex, ".avatar-large", [[0.5, 0.5]]), [BLUE]);
    await alex.getByRole("button", { name: "View profile" }).click();
    await pictureOf(alex, ".friend-profile", BLUE);
    await alex.getByRole("button", { name: "View full profile" }).click();
    await pictureOf(alex, ".sheet", BLUE);
    await alex.keyboard.press("Escape");
    // The league chat's preview can mention Sam too; pick his own row.
    await alex.locator('.chat-row:has([aria-label="Sam\'s picture"]) .chat-main').click();
    await pictureOf(alex, ".chat-head", BLUE);
    await alex.getByRole("button", { name: "Back" }).click();

    await tab(alex, "League");
    await pictureOf(alex, '.member:has-text("Sam")', BLUE);
    await pictureOf(alex, '.member:has-text("Alex")', RED);
    await expect(alex.locator('.member:has-text("Sam")').getByRole("img", { name: /crest$/ })).toBeVisible();
    await alex.locator(".member").filter({ hasText: "Sam" }).locator(".member-main").click();
    await pictureOf(alex, ".friend-profile", BLUE);
    await alex.keyboard.press("Escape");
    await alex.getByRole("tab", { name: "Ranks" }).click();
    await expect(alex.locator(".ladder-who .avatar-img")).toHaveCount(2);
    await alex.getByRole("tab", { name: "Overview" }).click();
    await pictureOf(alex, '.story:has-text("Sam")', BLUE);
    await pictureOf(alex, ".win-tile[aria-label^=\"Sam\"]", BLUE);
    await alex.locator(".win-tile[aria-label^=\"Sam\"]").first().click();
    await pictureOf(alex, ".viewer-top", BLUE);
    await alex.keyboard.press("Escape");
    await alex.locator(".clan-actions").getByRole("button", { name: /^Chat/ }).click();
    await pictureOf(alex, '.chat-system:has-text("You")', RED);
    await pictureOf(alex, '.chat-system:has-text("Sam")', BLUE);
    await alex.getByRole("button", { name: "Back" }).click();
    await alex.goto("/demo/next-week");
    await pictureOf(alex, '.standings-row:has-text("Sam")', BLUE);
    await alex.goBack();

    // Replacing gives a new address, and the old one stops working.
    const old = await saved(sam);
    await setPicture(sam, await image(sam, 800, 800, [GREEN], "image/jpeg"));
    await pictureOf(sam, ME, GREEN);
    expect((await saved(sam)).src).not.toBe(old.src);
    expect((await sam.request.get(old.src)).status()).toBe(404);
    // Alex picks it up when the app next checks in, without a reload.
    await tab(alex, "League");
    await alex.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(async () => pictureOf(alex, '.member:has-text("Sam")', GREEN)).toPass();

    // Same browser, other friend.
    await alex.getByRole("button", { name: /Switch to Sam/ }).click();
    await expect(alex.locator(".demo-switch")).toContainText("viewing as Sam");
    await tab(alex, "Profile");
    await pictureOf(alex, ME, GREEN);
    await alex.getByRole("button", { name: /Switch to Alex/ }).click();
    await expect(alex.locator(".demo-switch")).toContainText("viewing as Alex");
    await tab(alex, "Profile");
    await pictureOf(alex, ME, RED);

    // Removing brings the initial back for both.
    await clearPicture(sam);
    await expect(mine(sam)).toHaveText("S");
    await mine(sam).click();
    await expect(sam.getByRole("button", { name: "Take Photo" })).toBeVisible();
    await expect(sam.getByRole("button", { name: /View Profile Picture|Remove Photo/ })).toHaveCount(0);
    await tab(alex, "League"); await alex.reload();
    await expect(alex.locator('.member:has-text("Sam") .avatar-face')).toHaveText("S");
    await pictureOf(alex, '.member:has-text("Alex")', RED);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(restore.map((put) => put()));
    await closing(a, s);
  }
});

test("the saved file matches the preview, stands upright, and holds no metadata", async ({ browser }) => {
  const { context, page } = await newPerson(browser);
  try {
    // Stored sideways with an orientation tag, so upright it reads: yellow red / blue green.
    const photo = asPhonePhoto(await image(page, 1600, 1200, [RED, GREEN, BLUE, YELLOW], "image/jpeg"));
    expect(photo.buffer.includes("GPS-SECRET")).toBe(true);
    await library(page, photo);
    const spots = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];
    near(await colours(page, ".photo-stage canvas", spots), [YELLOW, RED, GREEN, BLUE]);

    await editor(page).getByRole("button", { name: "Rotate 90 degrees" }).click();
    near(await colours(page, ".photo-stage canvas", spots), [BLUE, YELLOW, RED, GREEN]);
    await editor(page).getByRole("slider", { name: "Zoom" }).fill("1.6");
    const box = (await page.locator(".photo-stage").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 25, { steps: 4 }); await page.mouse.up();
    await page.keyboard.press("ArrowUp");

    const grid = [0.15, 0.35, 0.5, 0.65, 0.85].flatMap((a) => [0.15, 0.5, 0.85].map((b) => [a, b]));
    const preview = await colours(page, ".photo-stage canvas", grid);
    await editor(page).getByRole("button", { name: "Save" }).click();
    await expect(editor(page)).toHaveCount(0);
    near(await colours(page, ".photo-button .avatar-img", grid), preview);

    const file = await saved(page);
    expect(file.type).toBe("image/webp");
    expect(file.cache).toBe("private, no-store");
    expect(file.body.length).toBeLessThan(200 * 1024);
    expect(file.body.includes("GPS-SECRET") || file.body.includes("EXIF")).toBe(false);
    expect(await myImg(page).evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([512, 512]);
  } finally { await closing(context); }
});

test("pinching zooms", async ({ browser }) => {
  const { context, page } = await newPerson(browser);
  try {
    await library(page, await image(page, 800, 800, [RED, GREEN, BLUE, YELLOW]));
    const box = (await page.locator(".photo-stage").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const touch = await context.newCDPSession(page);
    const fingers = (d: number) => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(40) });
    for (const d of [60, 80]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(d) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => Number(await page.getByRole("slider", { name: "Zoom" }).inputValue())).toBeGreaterThan(1.8);
  } finally { await closing(context); }
});

test("refuses files that aren't usable photos, and a cancelled choice changes nothing", async ({ browser }) => {
  const { context, page } = await newPerson(browser);
  try {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"><script>alert(1)</script></svg>');
    const tiny = await image(page, 20, 20, [RED]);
    const huge = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n\0\0\0\rIHDR", "latin1"), Buffer.from([0, 0, 0x75, 0x30, 0, 0, 0x75, 0x30]), Buffer.alloc(40)]); // 30000 x 30000
    const alert = page.getByRole("dialog").getByRole("alert");
    await mine(page).click();
    for (const [file, message] of [
      [{ name: "a.svg", mimeType: "image/svg+xml", buffer: svg }, "isn't a photo we can use"],
      [{ name: "disguised.png", mimeType: "image/png", buffer: svg }, "isn't a photo we can use"],
      [{ name: "broken.png", mimeType: "image/png", buffer: tiny.buffer.subarray(0, 40) }, "Couldn't read that image"],
      [tiny, "too small"],
      [{ name: "huge.png", mimeType: "image/png", buffer: huge }, "too large"],
      [{ name: "a.heic", mimeType: "image/heic", buffer: Buffer.from("\0\0\0\x18ftypheic".padEnd(64, "\0"), "latin1") }, "HEIC"],
    ] as [File, string][]) {
      await page.getByTestId("photo-library").setInputFiles(file);
      await expect(alert).toContainText(message);
    }
    await page.getByTestId("photo-library").setInputFiles([]); // closing the picker
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(mine(page)).toBeFocused();
    await expect(mine(page)).toHaveText("R");

    // Straight to the server, skipping the app's own checks.
    const post = (data: Buffer, type: string) => page.request.post("/api/avatar", { data, headers: { "content-type": type } });
    expect((await post(svg, "image/svg+xml")).status()).toBe(415);
    expect((await post(svg, "image/webp")).status()).toBe(422);
    expect((await post(Buffer.alloc(600 * 1024), "image/jpeg")).status()).toBe(413);
  } finally { await closing(context); }
});

test("a failed or offline save keeps the old picture and can be retried; double taps upload once", async ({ browser }) => {
  const { context, page } = await newPerson(browser);
  try {
    await setPicture(page, await image(page, 300, 300, [RED]));
    await library(page, await image(page, 300, 300, [BLUE]));
    const save = editor(page).getByRole("button", { name: /Save|Try again/ });

    let uploads = 0;
    await page.route("**/api/avatar", (route) => { uploads += 1; return route.fulfill({ status: 500, body: "oops" }); });
    await save.click();
    await expect(editor(page).getByRole("alert")).toContainText("hasn't changed");
    await context.setOffline(true);
    await save.click();
    await expect(editor(page).getByRole("alert")).toContainText("offline");
    await context.setOffline(false);
    await pictureOf(page, ME, RED);
    expect(uploads).toBe(1);

    await page.unroute("**/api/avatar");
    await page.route("**/api/avatar", async (route) => { uploads += 1; await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
    await save.evaluate((b: HTMLElement) => { b.click(); b.click(); });
    await expect(editor(page).getByRole("progressbar", { name: "Upload" })).toBeVisible();
    await expect(editor(page).getByRole("button", { name: "Cancel" })).toBeDisabled();
    await expect(editor(page)).toHaveCount(0);
    await pictureOf(page, ME, BLUE);
    expect(uploads).toBe(2);
  } finally { await closing(context); }
});

test("strangers and signed-out visitors can't fetch a picture or change one", async ({ browser, request }) => {
  const [one, two] = [await newPerson(browser), await newPerson(browser)];
  try {
    await setPicture(one.page, await image(one.page, 300, 300, [RED]));
    const { src } = await saved(one.page);
    expect((await two.page.request.get(src)).status()).toBe(404);
    expect((await request.get(src)).status()).toBe(404);
    expect((await request.post("/api/avatar", { data: Buffer.from("x"), headers: { "content-type": "image/webp" } })).status()).toBe(401);
    expect((await request.delete("/api/avatar")).status()).toBe(401);
    expect((await one.page.request.get(src)).status()).toBe(200);
  } finally { await closing(one.context, two.context); }
});

test("phones open their own camera", async ({ browser }) => {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  void _;
  const { context, page } = await newPerson(browser, pixel);
  try {
    await mine(page).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Take Photo" }).click();
    const picked = await chooser;
    expect(await picked.element().getAttribute("capture")).toBe("user");
    await picked.setFiles(await image(page, 400, 600, [GREEN]));
    await expect(editor(page)).toBeVisible();
  } finally { await closing(context); }
});

test("computers use the webcam, and a blocked or missing camera offers the library", async ({ browser }) => {
  const desktop = { viewport: { width: 1280, height: 800 } };
  const blocked = await newPerson(browser, desktop);
  await blocked.page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await mine(blocked.page).click();
  await blocked.page.getByRole("button", { name: "Take Photo" }).click();
  await expect(blocked.page.getByRole("alert").filter({ hasText: "Camera access is blocked" })).toBeVisible();
  const chooser = blocked.page.waitForEvent("filechooser");
  await blocked.page.getByRole("button", { name: "Choose a photo" }).click();
  await (await chooser).setFiles(await image(blocked.page, 300, 300, [RED]));
  await expect(editor(blocked.page)).toBeVisible();
  await blocked.context.close();

  const fake = await chromium.launch({ channel: "chromium", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  try {
    const { page } = await newPerson(fake, desktop);
    await mine(page).click();
    await page.getByRole("button", { name: "Take Photo" }).click();
    await page.getByRole("button", { name: "Capture" }).click();
    await editor(page).getByRole("button", { name: "Save" }).click();
    await expect(myImg(page)).toBeVisible();
  } finally { await fake.close(); }
});

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 800]]) {
  test(`every picture screen is accessible and fits at ${width}x${height}`, async ({ browser }) => {
    const { context, page } = await newPerson(browser, { viewport: { width, height } });
    const check = async (name: string) => {
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      await page.screenshot({ path: `artifacts/avatar-${name}-${width}.png` });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows`).toBe(true);
      const { violations } = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.failureSummary) })), name).toEqual([]);
    };
    try {
      for (const theme of ["cream", "midnight"]) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        await library(page, await image(page, 900, 700, [RED, GREEN, BLUE, YELLOW]));
        await expect(editor(page)).toBeVisible();
        await check(`${theme}-editor`);
        await expect(editor(page).getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
        await editor(page).getByRole("button", { name: "Save" }).click();
        await expect(editor(page)).toHaveCount(0);
        await mine(page).click();
        await check(`${theme}-menu`);
        await page.keyboard.press("Escape");
        await page.locator(".photo-button").getByRole("button", { name: /'s picture$/ }).click();
        await expect(page.getByRole("dialog", { name: /'s profile picture$/ }).getByRole("img")).toBeVisible();
        await check(`${theme}-view`);
        await page.keyboard.press("Escape");
        await mine(page).click();
        await page.getByRole("button", { name: "Remove Photo" }).click();
        await check(`${theme}-remove`);
        await page.getByRole("button", { name: "Keep it" }).click();
      }
    } finally { await closing(context); }
  });
}
