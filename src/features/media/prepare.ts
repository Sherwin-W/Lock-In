// Browser-only: turns whatever someone picked into proof we can send. The phone
// does the work, so originals (and the location inside them) never leave it.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { CAPTURE_TAGS, readCaptureTime } from "@/features/checkin/exif";
import { sniffImage } from "@/features/avatar/image-bytes";
import { PHOTO, THUMB } from "./limits";

export type ReadyProof = {
  kind: "photo" | "video"; file: Blob; thumb: Blob;
  /** SHA-256 of the original file, so the same one can't be reused (in strict mode). */
  hash: string;
  /** When it was taken, as the file says; null when it doesn't. */
  takenLocal: string | null; offsetMin: number | null;
  durationMs: number | null;
  /** The browser had to leave the sound out. */
  silent?: boolean;
};
export type PrepareOptions = {
  /** 0–1, only where real progress is known. */
  onProgress?: (fraction: number) => void; signal?: AbortSignal;
  /** Keep only the first 15 seconds of a longer video. */
  trim?: boolean;
  /** Recorded in the app just now, so the clock is the capture time. */
  live?: boolean;
};

/** message is an error code understood by friendlyError(). */
export class ProofError extends Error {
  constructor(code: string, readonly seconds?: number) { super(code); }
}
const cancelled = () => new DOMException("cancelled", "AbortError");

export async function prepareProof(file: File, options: PrepareOptions = {}): Promise<ReadyProof> {
  if (!file.size) throw new ProofError("unreadable_photo");
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const image = sniffImage(head);
  const looksVideo = !image && (file.type.startsWith("video/") || /^(ftyp|moov|wide|mdat)$/.test(String.fromCharCode(...head.subarray(4, 8))) || (head[0] === 0x1a && head[1] === 0x45));
  const ready = looksVideo ? await (await import("./video")).prepareVideo(file, options) : await preparePhoto(file, options);
  if (options.signal?.aborted) throw cancelled();
  return ready;
}

/** Hash in pieces: a long video never has to fit in memory. */
export async function hashFile(file: Blob, signal?: AbortSignal) {
  const h = sha256.create();
  const STEP = 4 * 1024 * 1024;
  for (let at = 0; at < file.size; at += STEP) {
    if (signal?.aborted) throw cancelled();
    h.update(new Uint8Array(await file.slice(at, at + STEP).arrayBuffer()));
  }
  return bytesToHex(h.digest());
}

export const toJpeg = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(b) : reject(new ProofError("unreadable_photo"))), "image/jpeg", quality));

function draw(source: CanvasImageSource, width: number, height: number, from?: [number, number, number, number]) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProofError("unreadable_photo");
  ctx.fillStyle = "#fff"; // see-through pictures get paper behind them, not black
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  if (from) ctx.drawImage(source, ...from, 0, 0, width, height); else ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}
/** iPhones hand canvas memory back only when it is emptied. */
const release = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

/** The small square for the gallery: the middle of the picture. */
export async function makeThumb(source: CanvasImageSource, width: number, height: number) {
  const side = Math.min(width, height), edge = Math.min(THUMB.edge, side);
  const canvas = draw(source, edge, edge, [(width - side) / 2, (height - side) / 2, side, side]);
  try {
    let blob = await toJpeg(canvas, 0.72);
    if (blob.size > THUMB.hardBytes) blob = await toJpeg(canvas, 0.4);
    return blob;
  } finally { release(canvas); }
}

async function preparePhoto(file: File, { signal, live }: PrepareOptions): Promise<ReadyProof> {
  let tags: Record<string, unknown> | undefined;
  try {
    const { default: exifr } = await import("exifr"); // loaded only when a photo is picked
    tags = await exifr.parse(file, { pick: [...CAPTURE_TAGS], reviveValues: false });
  } catch { tags = undefined; }
  // Undated images (screenshots, saved photos) are sent without a date; the
  // server decides. While strict proof is off, any photo counts for today.
  const taken = live ? takenAt(new Date()) : readCaptureTime(tags);
  const hash = await hashFile(file, signal);

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // <img> applies EXIF orientation
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, PHOTO.longEdge / Math.max(w, h));
    // Redrawing drops every EXIF field (including GPS).
    const canvas = draw(img, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    try {
      let blob = await toJpeg(canvas, 0.82);
      for (const q of [0.74, 0.66, 0.56]) { if (blob.size <= PHOTO.targetBytes) break; blob = await toJpeg(canvas, q); }
      return { kind: "photo", file: blob, thumb: await makeThumb(canvas, canvas.width, canvas.height), hash, ...taken, durationMs: null };
    } finally { release(canvas); }
  } catch (e) {
    throw e instanceof ProofError ? e : new ProofError("unreadable_photo");
  } finally { URL.revokeObjectURL(url); }
}

/** A moment as the check-in rules expect it: UTC wall-clock time with a zero offset. */
export const takenAt = (when: Date | null) => ({ takenLocal: when ? when.toISOString().slice(0, 19) : null, offsetMin: when ? 0 : null });

