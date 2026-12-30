import { describe, expect, it } from "vitest";
import { cleanAvatar, readImageSize, sniffImage } from "./image-bytes";

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [n >> 8, n & 255];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const segment = (marker: number, body: number[]) => [0xff, marker, ...be16(body.length + 2), ...body];
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(s);

const GPS = segment(0xe1, ascii("Exif\0\0GPS 37.7749,-122.4194"));
const frame = (w: number, h: number) => segment(0xc0, [8, ...be16(h), ...be16(w), 1, 1, 0x11, 0]);
const SCAN = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const jpeg = (w: number, h: number, ...extra: number[][]) =>
  bytes([0xff, 0xd8], segment(0xe0, ascii("JFIF\0")), ...extra, segment(0xe2, ascii("ICC_PROFILE\0")), frame(w, h), SCAN, [0xff, 0xd9]);

const chunk = (name: string, body: number[]) => [...ascii(name), ...le24(body.length), 0, ...body, ...(body.length % 2 ? [0] : [])];
const riff = (...chunks: number[][]) => {
  const body = [...ascii("WEBP"), ...chunks.flat()];
  return bytes(ascii("RIFF"), [...le24(body.length), 0], body);
};
const vp8 = (w: number, h: number) => chunk("VP8 ", [0x10, 0, 0, 0x9d, 0x01, 0x2a, w & 255, w >> 8, h & 255, h >> 8, 1, 2, 3]);
const vp8x = (flags: number, w: number, h: number) => chunk("VP8X", [flags, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)]);

describe("sniffImage", () => {
  it("goes by content and refuses everything that isn't a photo", () => {
    const pad = (s: string) => new Uint8Array(ascii(s.padEnd(32)));
    expect(sniffImage(jpeg(10, 10))).toBe("jpeg");
    expect(sniffImage(riff(vp8(10, 10)))).toBe("webp");
    expect(sniffImage(pad("\0\0\0\x18ftypheic"))).toBe("heic");
    for (const bad of ["<svg xmlns='http://www.w3.org/2000/svg'>", "<?xml version='1.0'?><svg/>", "GIF89a", "%PDF-1.7", "<html><script>", ""]) {
      expect(sniffImage(pad(bad)), bad).toBeNull();
    }
  });
});

describe("readImageSize", () => {
  it("reads JPEG, PNG and WebP headers without decoding", () => {
    expect(readImageSize(jpeg(8064, 6048, GPS))).toEqual({ width: 8064, height: 6048 });
    expect(readImageSize(bytes([0x89], ascii("PNG\r\n\x1a\n"), [0, 0, 0, 13], ascii("IHDR"), [0, 1, 0, 0, 0, 0, 2, 0]))).toEqual({ width: 65536, height: 512 });
    expect(readImageSize(riff(vp8(512, 300)))).toEqual({ width: 512, height: 300 });
    expect(readImageSize(riff(vp8x(0, 4000, 3000), vp8(1, 1)))).toEqual({ width: 4000, height: 3000 });
  });
  it("survives truncated files", () => {
    const whole = jpeg(100, 100, GPS);
    for (let i = 0; i < whole.length; i++) { readImageSize(whole.subarray(0, i)); expect(cleanAvatar(whole.subarray(0, i))).toBeNull(); }
  });
});

describe("cleanAvatar", () => {
  it("strips location and other metadata from JPEGs, and keeps the picture and its colours", () => {
    const dirty = bytes([...jpeg(512, 512, GPS, segment(0xfe, ascii("my comment")))], ascii("trailing GPS"));
    const clean = cleanAvatar(dirty)!;
    expect(clean).toMatchObject({ ext: "jpg", type: "image/jpeg" });
    expect(clean.bytes).toEqual(jpeg(512, 512));
    expect(has(clean.bytes, "GPS")).toBe(false);
  });
  it("strips metadata from WebP and fixes its header", () => {
    const clean = cleanAvatar(riff(vp8x(0x0c, 512, 512), vp8(512, 512), chunk("EXIF", ascii("GPS 1,2")), chunk("XMP ", ascii("me"))))!;
    expect(clean).toMatchObject({ ext: "webp", type: "image/webp" });
    expect(clean.bytes).toEqual(riff(vp8x(0, 512, 512), vp8(512, 512)));
  });
  it("refuses wrong shapes, sizes, types and tampered files", () => {
    for (const [why, b] of Object.entries({
      "too wide": jpeg(513, 513), "not square": jpeg(512, 400), "no size": jpeg(0, 0),
      "two frames": jpeg(10, 10, frame(10, 10)),
      animated: riff(vp8x(0x02, 10, 10), vp8(10, 10)),
      "lying canvas": riff(vp8x(0, 10, 10), vp8(4000, 4000)),
      "no image": riff(vp8x(0, 10, 10)),
      "too many bytes": bytes([...jpeg(10, 10)], new Array(600 * 1024).fill(0)),
      svg: new Uint8Array(ascii("<svg onload='alert(1)' xmlns='http://www.w3.org/2000/svg'/>")),
      empty: new Uint8Array(),
    })) expect(cleanAvatar(b), why).toBeNull();
  });
});
