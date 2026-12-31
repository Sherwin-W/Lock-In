import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { readImageSize } from "../../src/features/avatar/image-bytes";
import { blobSource, readMp4 } from "../../src/features/media/mp4";
import { checkIn, nextTask, pickProof } from "./checkin";
import { goTab, twoFriends } from "./people";
import { touches } from "./touch";

const FIX = "tests/e2e/fixtures/", PHOTO = "src/lib/local/fixtures/run.jpg", CLIP = "src/lib/local/fixtures/clip-run.mp4";
const preview = (p: Page) => p.locator(".proof-preview");
const send = (p: Page) => p.getByRole("button", { name: "Check in", exact: true });
type Win = { items: { proofs: { path: string; thumb: string; kind: string; duration_ms: number | null }[] }[]; urls: Record<string, string> };
async function newest(page: Page, league: string) {
  const id = league.split("/").pop()!;
  const { data } = await (await page.request.get(`/api/data/wins?league=${id}`)).json() as { data: Win };
  const proof = data.items[0].proofs[0];
  const { data: urls } = await (await page.request.get(`/api/data/media?paths=${proof.path}`)).json();
  const [file, thumb] = await Promise.all([page.request.get(urls[proof.path]), page.request.get(data.urls[proof.thumb])]);
  return { proof, url: urls[proof.path] as string, type: file.headers()["content-type"], body: await file.body(), thumb: await thumb.body() };
}
const mp4 = async (body: Buffer) => (await readMp4(blobSource(new Blob([new Uint8Array(body)]))))!;

test("photo and video check-ins: prepared on the phone, seen by the other, one viewer for both", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ana, ben, league, errors, close } = await twoFriends(browser);
  try {
    // A big photo is shrunk, straightened out and gets a small square.
    const big = Buffer.from((await ana.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 4000, height: 3000 }); const x = c.getContext("2d")!; for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${i * 7} 70% 55%)`; x.fillRect((i % 36) * 112, Math.floor(i / 36) * 120, 112, 120); } return c.toDataURL("image/jpeg", 0.95); })).split(",")[1], "base64");
    await pickProof(ana, nextTask(ana), { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: big });
    await expect(preview(ana).locator("img")).toBeVisible();
    await ana.getByRole("button", { name: "Replace" }).tap(); // changed their mind
    await expect(ana.getByRole("button", { name: /^Record Video/ })).toBeVisible();
    await ana.keyboard.press("Escape");
    await checkIn(ana, nextTask(ana), { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: big });
    await expect(ana.locator(".task-done .task-thumb img")).toBeVisible();
    const photo = await newest(ana, league);
    expect(photo.type).toBe("image/jpeg");
    expect(readImageSize(photo.body)).toEqual({ width: 1600, height: 1200 });
    expect(photo.body.length).toBeLessThan(520 * 1024);
    expect(readImageSize(photo.thumb)).toEqual({ width: 400, height: 400 });
    expect(photo.thumb.length).toBeLessThan(80 * 1024);

    // Ben records 60 fps 1080p with a location: it arrives as a small 720p MP4 without it.
    await pickProof(ben, nextTask(ben), FIX + "big.mov");
    await expect(preview(ben).locator("video")).toBeVisible({ timeout: 40_000 });
    await expect(ben.getByText(/^3 seconds · /)).toBeVisible();
    await send(ben).tap();
    await expect(ben.locator(".task-done")).toHaveCount(1);
    const video = await newest(ben, league), info = await mp4(video.body);
    expect(video.type).toBe("video/mp4");
    expect(info).toMatchObject({ width: 1280, height: 720, videoCodec: "avc1", hasLocation: false, fragmented: false });
    expect(info.fps).toBeLessThanOrEqual(31);
    expect(video.body.length).toBeLessThan(5 * 1024 * 1024);
    expect(video.proof).toMatchObject({ kind: "video" });
    expect((await ben.request.get(video.url, { headers: { Range: "bytes=0-99" } })).status()).toBe(206); // seeking
    await checkIn(ben, nextTask(ben), FIX + "clip.webm");
    expect((await mp4((await newest(ben, league)).body)).videoCodec).toBe("avc1");

    // Ana opens the gallery: no video is downloaded until she opens one.
    const videos: string[] = [];
    ana.on("request", (r) => { if (r.url().includes(".mp4")) videos.push(r.url()); });
    await ana.goto(`${league}?tab=league`);
    await expect(ana.locator(".win-tile")).toHaveCount(3);
    await expect(ana.locator(".win-video")).toHaveText(["0:03", "0:03"]);
    await ana.waitForTimeout(500);
    expect(videos).toEqual([]);
    const at = await ana.evaluate(() => { document.getElementById("wins")!.scrollIntoView({ behavior: "instant" }); return scrollY; });
    await ana.locator(".win-tile").first().tap();
    const viewer = ana.getByRole("dialog", { name: /'s win$/ }), player = viewer.locator("video"), finger = await touches(ana);
    await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2);
    expect(await player.evaluate((v: HTMLVideoElement) => [v.muted, v.paused, v.playsInline])).toEqual([true, false, true]);
    await viewer.getByRole("button", { name: "Pause" }).tap();
    await expect(viewer.getByRole("button", { name: "Play" })).toBeVisible();
    await viewer.getByRole("button", { name: "Turn sound on" }).tap();
    expect(await player.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
    await expect(viewer.getByText(/Video proof · Counted/)).toBeVisible();
    await expect(viewer.getByText("+20 LP")).toBeVisible();
    // Swiping on lets go of the first video and never plays two.
    const old = await player.elementHandle();
    await finger.drag([320, 380], [60, 385]);
    await expect(viewer.getByText("2 / 3")).toBeVisible();
    await expect(ana.locator("video")).toHaveCount(1);
    expect(await old!.evaluate((v) => [(v as HTMLVideoElement).paused, v.getAttribute("src")])).toEqual([true, null]);
    // In the background it stops.
    await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
    await ana.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
    expect(await player.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await ana.evaluate(() => { delete (document as { visibilityState?: string }).visibilityState; });
    // Then the photo, which zooms; swiping while zoomed only moves it.
    await finger.drag([320, 380], [60, 385]);
    await expect(viewer.getByText("3 / 3")).toBeVisible();
    await expect(viewer.locator("img.media-full.ready")).toBeVisible();
    await finger.pinch([195, 380], 80, 220);
    await finger.drag([100, 380], [300, 380]);
    await expect(viewer.getByText("3 / 3")).toBeVisible();
    await finger.tap([195, 380]); await finger.tap([195, 380]);
    await ana.waitForTimeout(400);
    await finger.drag([195, 330], [200, 640]);
    await expect(viewer).toHaveCount(0);
    expect(await ana.locator("video").count()).toBe(0);
    expect(await ana.evaluate(() => scrollY)).toBe(at);
    // Only Ben's.
    await ana.locator(".story").filter({ hasText: "Ben" }).tap();
    await expect(ana.locator(".win-tile")).toHaveCount(2);

    // Someone outside the league gets nothing: no file, thumbnail, list or address.
    const outside = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    for (const u of [video.url, photo.url]) expect((await outside.request.get(u)).status()).toBe(404);
    expect((await outside.request.get(`/api/data/wins?league=${league.split("/").pop()}`)).status()).toBe(401);
    await outside.close();
    // Undoing removes both files.
    await goTab(ben, "Tasks");
    const gone = await newest(ben, league);
    await ben.locator(".task-done").last().tap();
    await ben.getByRole("button", { name: "Undo this check-in" }).tap();
    await expect(ben.locator(".task-done")).toHaveCount(1);
    expect((await ben.request.get(gone.url)).status()).toBe(404);
    expect((await ben.request.get(gone.url.replace(".mp4", "-t.jpg"))).status()).toBe(404);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test("what can't be used says so, and failures leave nothing behind", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ana, ben, league, errors, close } = await twoFriends(browser);
  try {
    // Not really a video, not really a photo.
    await pickProof(ana, nextTask(ana), { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("this is not a video at all, sorry") });
    await expect(ana.getByRole("alert").filter({ hasText: "Couldn't use that video" })).toBeVisible();
    const again = async (file: Parameters<typeof pickProof>[2]) => { const c = ana.waitForEvent("filechooser"); await ana.getByRole("button", { name: /^Choose from Library/ }).tap(); await (await c).setFiles(file); };
    await again({ name: "renamed.mp4", mimeType: "video/mp4", buffer: (await readFile(FIX + "big.mov")).subarray(0, 40_000) }); // cut off half way
    await expect(ana.getByRole("alert").filter({ hasText: "Couldn't use that video" })).toBeVisible();
    // Too long: offers the first 15 seconds.
    await again(FIX + "long.mp4");
    await expect(ana.getByText("This video is 21 seconds long.", { exact: false })).toBeVisible();
    await ana.getByRole("button", { name: "Use the first 15 seconds" }).tap();
    await expect(ana.getByText(/^15 seconds · /)).toBeVisible({ timeout: 40_000 });

    // The connection drops while sending: keep the preview, say so, and try again.
    await ana.route("**/api/local/upload**", (r) => r.abort());
    await send(ana).tap();
    await expect(ana.getByRole("alert").filter({ hasText: /connection/i })).toBeVisible();
    await expect(preview(ana)).toBeVisible();
    await ana.unroute("**/api/local/upload**");
    // Stop half way.
    let hold: () => void = () => {};
    const held = new Promise<void>((r) => { hold = r; });
    await ana.route("**/api/local/upload**", async (r) => { await held; await r.continue().catch(() => {}); });
    await ana.getByRole("button", { name: "Try again" }).tap();
    await ana.getByRole("button", { name: "Stop", exact: true }).tap();
    await expect(send(ana)).toBeVisible();
    hold(); await ana.unroute("**/api/local/upload**");
    // Two quick taps are one check-in.
    let sends = 0;
    ana.on("request", (r) => { if (r.url().includes("/api/local/upload") && r.url().includes(".mp4")) sends++; });
    await send(ana).dblclick().catch(() => {});
    await expect(ana.locator(".task-done")).toHaveCount(1);
    expect(sends).toBe(1);
    const kept = await mp4((await newest(ana, league)).body);
    expect(kept.durationMs).toBeLessThanOrEqual(15_500);
    expect(kept.hasLocation).toBe(false);

    // The storage address itself refuses the wrong thing, the wrong size and other people's folders.
    const id = league.split("/").pop()!, mine = (await newest(ana, league)).proof.path.split("/")[1], uuid = () => crypto.randomUUID();
    const put = (p: Page, path: string, type: string, data: Buffer) => p.request.put(`/api/local/upload?path=${encodeURIComponent(path)}`, { headers: { "content-type": type }, data }).then((r) => r.status());
    const jpg = await readFile(PHOTO), clip = await readFile(CLIP);
    expect(await put(ana, `${id}/${mine}/${uuid()}.mp4`, "video/mp4", jpg)).toBe(400);
    expect(await put(ana, `${id}/${mine}/${uuid()}.jpg`, "image/jpeg", clip)).toBe(400);
    expect(await put(ana, `${id}/${mine}/${uuid()}.mp4`, "video/mp4", Buffer.concat([clip, Buffer.alloc(5 * 1024 * 1024)]))).toBe(413);
    expect(await put(ben, `${id}/${mine}/${uuid()}.jpg`, "image/jpeg", jpg)).toBe(400);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test("a computer records with its own camera", async ({ playwright, browser }) => {
  const { ana, close } = await twoFriends(browser, { viewport: { width: 1280, height: 800 } });
  const state = await ana.context().storageState(), url = ana.url();
  await close();
  const cam = await playwright.chromium.launch({ channel: "chromium", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  try {
    const page = await (await cam.newContext({ baseURL: test.info().project.use.baseURL, storageState: state, viewport: { width: 1280, height: 800 } })).newPage();
    // This test browser's pretend microphone never answers; play a computer without one.
    await page.addInitScript(() => { const media = navigator.mediaDevices, ask = media.getUserMedia.bind(media); media.getUserMedia = (c) => c?.audio ? Promise.reject(new DOMException("none", "NotFoundError")) : ask(c); });
    await page.goto(url.replace("tab=league", "tab=tasks"));
    await nextTask(page).click();
    await page.getByRole("button", { name: /^Record Video/ }).click();
    await page.getByRole("button", { name: "Start recording" }).click();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Stop recording" }).click();
    await expect(preview(page).locator("video")).toBeVisible({ timeout: 40_000 });
    await send(page).click();
    await expect(page.locator(".task-done")).toHaveCount(1);
    await nextTask(page).click();
    await page.getByRole("button", { name: /^Take Photo/ }).click();
    await page.getByRole("button", { name: "Take photo", exact: true }).click();
    await expect(preview(page).locator("img")).toBeVisible();
  } finally { await cam.close(); }
});
