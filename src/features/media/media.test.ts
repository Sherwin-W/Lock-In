import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import type { FeedItem } from "@/features/review/types";
import { leadersAndMe } from "@/features/app/league/leaders";
import { mergeNewest } from "@/features/app/wins/useWins";
import { checkUpload } from "@/lib/proof-check";
import { fitVideo, videoBitrate, VIDEO } from "./limits";
import { blobSource, readMp4, withoutNotes } from "./mp4";

const load = async (p: string) => new Uint8Array(await readFile(p));
const blob = (b: Uint8Array) => new Blob([new Uint8Array(b)]);
let clip: Uint8Array, long: Uint8Array, photo: Uint8Array, thumb: Uint8Array;
beforeAll(async () => {
  [clip, long, photo, thumb] = await Promise.all(["src/lib/local/fixtures/clip-run.mp4", "tests/e2e/fixtures/long.mp4", "src/lib/local/fixtures/run.jpg", "src/lib/local/fixtures/run-t.jpg"].map(load));
});

describe("limits", () => {
  it("fits 720p both ways up, never enlarges, always even", () => {
    expect(fitVideo(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(fitVideo(2160, 3840)).toEqual({ width: 720, height: 1280 });
    expect(fitVideo(320, 240)).toEqual({ width: 320, height: 240 });
    expect(fitVideo(1001, 777).width % 2).toBe(0);
  });
  it("aims below the hard limit at every length", () => {
    for (const s of [1, 5, 10, 15]) expect(((videoBitrate(s) + VIDEO.audioBitrate) * s) / 8).toBeLessThan(VIDEO.hardBytes * 0.9);
  });
});

describe("reading MP4s", () => {
  it("knows length, size, codecs, place and date", async () => {
    expect(await readMp4(blobSource(blob(clip)))).toMatchObject({ width: 720, height: 1280, videoCodec: "avc1", audioCodec: "mp4a", hasLocation: false, fragmented: false });
    const v = (await readMp4(blobSource(blob(long))))!;
    expect(v.durationMs).toBe(21_000);
    expect(v.hasLocation).toBe(true);
    expect(v.recordedAt?.toISOString()).toBe("2026-01-02T03:04:05.000Z");
  });
  it("removes the notes without touching the pictures", async () => {
    const clean = (await withoutNotes(blob(long)))!, v = (await readMp4(blobSource(clean)))!;
    expect(clean.size).toBe(long.length);
    expect(v).toMatchObject({ durationMs: 21_000, hasLocation: false, videoCodec: "avc1" });
  });
  it("isn't fooled by names, cut-off files or nonsense", async () => {
    for (const b of [photo, clip.subarray(0, 500), new Uint8Array(0), new TextEncoder().encode("....ftypmp42 nothing else in here"), new Uint8Array(4096).fill(255)]) expect(await readMp4(blobSource(blob(b)))).toBeNull();
  });
});

describe("the server's own look at an upload", () => {
  const storage = (files: Record<string, Uint8Array>) => ({ storage: { from: () => ({
    createSignedUrls: async ([p]: string[]) => ({ data: [{ path: p, signedUrl: files[p] ? `/x?${p}` : null }] }),
    download: async (p: string) => ({ data: files[p] ? blob(files[p]) : null }),
  }) } }) as never;
  const check = (path: string, file: Uint8Array, small: Uint8Array = thumb) => checkUpload(storage({ [path]: file, t: small }), "proofs", path, "t");
  it("accepts a good photo and a good video, with facts from the files", async () => {
    expect(await check("a.jpg", photo)).toEqual({ ok: true, media: { width: 1200, height: 1600, duration_ms: null } });
    expect(await check("a.mp4", clip)).toMatchObject({ ok: true, media: { width: 720, height: 1280, duration_ms: 6000 } });
  });
  it("refuses a photo called video, a video called photo, long or located videos, and big thumbnails", async () => {
    expect(await check("a.mp4", photo)).toEqual({ ok: false, error: "invalid_video" });
    expect(await check("a.jpg", clip)).toEqual({ ok: false, error: "invalid_photo" });
    expect(await check("a.mp4", long)).toEqual({ ok: false, error: "invalid_video" });
    const plain = new Uint8Array(await (await withoutNotes(blob(long)))!.arrayBuffer());
    expect(await check("a.mp4", plain)).toEqual({ ok: false, error: "video_too_long" });
    expect(await check("a.jpg", photo, photo)).toEqual({ ok: false, error: "invalid_photo" });
    expect(await checkUpload(storage({}), "proofs", "a.jpg", "t")).toEqual({ ok: false, error: "upload_failed" });
  });
});

describe("lists", () => {
  const win = (n: number) => ({ checkin_id: String(n), created_at: `2026-01-${String(n).padStart(2, "0")}T00:00:00Z` }) as FeedItem;
  const ids = (l: FeedItem[]) => l.map((i) => i.checkin_id).join();
  it("puts the newest page on top, keeps older pages and drops what was undone", () => {
    expect(ids(mergeNewest([win(9), win(8), win(6)], [win(8), win(7), win(6), win(5), win(4)], true))).toBe("9,8,6,5,4");
    expect(ids(mergeNewest([win(9)], [win(8)], false))).toBe("9");
  });
  const m = (n: number, points: number, is_me = false) => ({ user_id: String(n), display_name: `P${n}`, points, is_me, today_points: 0, active_days: 0 }) as never;
  it("shows small leagues whole, big ones as leaders and you", () => {
    expect(leadersAndMe([m(1, 1), m(2, 3)]).shown.map((s) => s.place)).toEqual([1, 2]);
    const many = Array.from({ length: 12 }, (_, i) => m(i, 100 - i, i === 8));
    expect(leadersAndMe(many)).toMatchObject({ gap: true });
    expect(leadersAndMe(many).shown.map((s) => s.place)).toEqual([1, 2, 3, 4, 5, 9]);
    expect(leadersAndMe(Array.from({ length: 12 }, (_, i) => m(i, 100 - i, i === 2))).shown).toHaveLength(5);
  });
});
