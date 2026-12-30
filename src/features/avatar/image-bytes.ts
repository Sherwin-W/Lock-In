// Pure helpers that read image files byte by byte, without decoding them. The
// phone uses them to refuse files before decoding; the server uses
// cleanAvatar() on every upload, since a request may not come from our editor.

export type ImageKind = "jpeg" | "png" | "webp" | "heic";
export type Size = { width: number; height: number };

/** Largest picture we store, per side. */
export const AVATAR_EDGE = 512;
export const AVATAR_MAX_BYTES = 512 * 1024;

const text = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));
const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u24le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u32le = (b: Uint8Array, at: number) => (u24le(b, at) | (b[at + 3] << 24)) >>> 0;

/** What a file really is, whatever its name or type says. Null for SVG, GIF, PDF… */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (u32(b, 0) === 0x89504e47 && u32(b, 4) === 0x0d0a1a0a) return "png";
  if (text(b, 0, 4) === "RIFF" && text(b, 8, 4) === "WEBP") return "webp";
  if (text(b, 4, 4) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(text(b, 8, 4))) return "heic";
  return null;
}

const isFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** Pixel size from the header, or null when it isn't in these bytes (or is HEIC). */
export function readImageSize(b: Uint8Array): Size | null {
  const kind = sniffImage(b);
  if (kind === "png") return b.length >= 24 ? { width: u32(b, 16), height: u32(b, 20) } : null;
  if (kind === "webp") return b.length >= 30 ? webpSize(text(b, 12, 4), b, 20) : null;
  if (kind !== "jpeg") return null;
  for (let at = 2; at + 9 < b.length && b[at] === 0xff; ) {
    const marker = b[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    if (isFrame(marker)) return { width: u16(b, at + 7), height: u16(b, at + 5) };
    if (marker === 0xda) return null;
    at += 2 + u16(b, at + 2);
  }
  return null;
}

function webpSize(chunk: string, b: Uint8Array, at: number): Size | null {
  if (at + 10 > b.length) return null;
  if (chunk === "VP8X") return { width: u24le(b, at + 4) + 1, height: u24le(b, at + 7) + 1 };
  if (chunk === "VP8 " && u24le(b, at + 3) === 0x2a019d) {
    return { width: (b[at + 6] | (b[at + 7] << 8)) & 0x3fff, height: (b[at + 8] | (b[at + 9] << 8)) & 0x3fff };
  }
  if (chunk === "VP8L" && b[at] === 0x2f) {
    const bits = u32le(b, at + 1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}

function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export type CleanAvatar = { bytes: Uint8Array<ArrayBuffer>; ext: "webp" | "jpg"; type: "image/webp" | "image/jpeg" };

/**
 * Check an uploaded picture and rebuild it without metadata (EXIF, GPS, XMP,
 * comments, anything after the image). Null unless it is a still, square JPEG
 * or WebP of at most 512px and 512 KB.
 */
export function cleanAvatar(b: Uint8Array): CleanAvatar | null {
  if (!b.length || b.length > AVATAR_MAX_BYTES) return null;
  const kind = sniffImage(b);
  const bytes = kind === "jpeg" ? cleanJpeg(b) : kind === "webp" ? cleanWebp(b) : null;
  const size = bytes && readImageSize(bytes);
  if (!size || size.width !== size.height || size.width < 1 || size.width > AVATAR_EDGE) return null;
  return kind === "jpeg" ? { bytes, ext: "jpg", type: "image/jpeg" } : { bytes, ext: "webp", type: "image/webp" };
}

function cleanJpeg(b: Uint8Array) {
  const keep = [b.subarray(0, 2)];
  let frames = 0;
  let scans = 0;
  let at = 2;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1];
    if (marker === 0xff) { at += 1; continue; } // padding
    if (marker === 0xd9) return frames === 1 && scans ? join([...keep, b.subarray(at, at + 2)]) : null;
    if (at + 4 > b.length) return null;
    let end = at + 2 + u16(b, at + 2);
    if (end < at + 4 || end > b.length) return null;
    if (isFrame(marker)) frames += 1;
    if (marker === 0xda) {
      scans += 1;
      // Compressed data runs until a marker that isn't an escape or a restart.
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end += 1;
    }
    const app = marker >= 0xe0 && marker <= 0xef;
    // Needed for correct colours: JFIF, ICC profile, Adobe transform.
    const colour = marker === 0xe0 || marker === 0xee || (marker === 0xe2 && text(b, at + 4, 11) === "ICC_PROFILE");
    if (marker !== 0xfe && (!app || colour)) keep.push(b.subarray(at, end));
    at = end;
  }
  return null; // cut off
}

function cleanWebp(b: Uint8Array) {
  const end = 8 + u32le(b, 4);
  if (end > b.length) return null;
  const keep: Uint8Array[] = [];
  let canvas: Size | null = null;
  let image: Size | null = null;
  for (let at = 12; at + 8 <= end; ) {
    const chunk = text(b, at, 4);
    const next = at + 8 + u32le(b, at + 4) + (b[at + 4] & 1);
    if (next > end) return null;
    if (chunk === "VP8X") {
      if (b[at + 8] & 0x02) return null; // animated
      canvas = webpSize(chunk, b, at + 8);
      const header = b.slice(at, next);
      header[8] &= ~0x0c; // no EXIF, no XMP
      keep.push(header);
    } else if (chunk === "VP8 " || chunk === "VP8L") {
      if (image) return null;
      image = webpSize(chunk, b, at + 8);
      keep.push(b.subarray(at, next));
    } else if (chunk === "ICCP" || chunk === "ALPH") keep.push(b.subarray(at, next));
    at = next;
  }
  if (!image || (canvas && (canvas.width !== image.width || canvas.height !== image.height))) return null;
  const out = join([b.subarray(0, 12), ...keep]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}
