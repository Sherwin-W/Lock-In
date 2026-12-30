// Browser-only: open a chosen photo safely, and turn a crop into a small file.
import { drawView, outputEdge, type View } from "./crop";
import { AVATAR_EDGE, readImageSize, sniffImage } from "./image-bytes";

/** message is an error code understood by friendlyError(). */
export class PhotoError extends Error {}

const MAX_FILE = 30 * 1024 * 1024;
const MAX_PIXELS = 64_000_000; // above a 48 MP phone photo
const MIN_EDGE = 64;
/** Photos are edited at this size, so a huge original isn't kept in memory. */
const WORK_EDGE = 2048;
const TARGET_BYTES = 200 * 1024;

export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  if (file.size > MAX_FILE) throw new PhotoError("photo_too_big");
  let url: string | undefined;
  const img = new Image();
  let kind;
  try {
    const head = new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer());
    kind = sniffImage(head);
    if (!kind) throw new PhotoError("photo_unsupported");
    const size = readImageSize(head);
    if (size && size.width * size.height > MAX_PIXELS) throw new PhotoError("photo_too_big");
    // Decode as what the bytes are, not what the file claims to be.
    url = URL.createObjectURL(new Blob([file], { type: `image/${kind}` }));
    img.src = url;
    await img.decode(); // <img> applies EXIF orientation
    const { naturalWidth: w, naturalHeight: h } = img;
    if (w * h > MAX_PIXELS) throw new PhotoError("photo_too_big");
    if (Math.min(w, h) < MIN_EDGE) throw new PhotoError("photo_too_small");
    const scale = Math.min(1, WORK_EDGE / Math.max(w, h));
    return draw(img, Math.round(w * scale), Math.round(h * scale));
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError(kind === "heic" ? "photo_heic" : "unreadable_photo");
  } finally {
    img.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
  }
}

/** Copy an image or video frame to a canvas (mirrored for the selfie camera). */
export function draw(from: CanvasImageSource, width: number, height: number, mirror = false) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: Math.max(1, width), height: Math.max(1, height) });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("unreadable_photo");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // behind transparent PNGs
  ctx.fillRect(0, 0, width, height);
  if (mirror) { ctx.translate(width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(from, 0, 0, width, height);
  return canvas;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** The cropped square, at most 512px: WebP, or JPEG where WebP can't be written (Safari). */
export async function renderAvatar(source: HTMLCanvasElement, view: View): Promise<Blob> {
  const edge = outputEdge(view, source, AVATAR_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = edge;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("unreadable_photo");
  drawView(ctx, source, view, edge);
  let best: Blob | null = null;
  for (const quality of [0.88, 0.78, 0.65, 0.5]) {
    best = await encode(canvas, "image/webp", quality);
    // Browsers that can't write WebP hand back a PNG instead.
    if (best?.type !== "image/webp") best = await encode(canvas, "image/jpeg", quality);
    if (best && best.size <= TARGET_BYTES) break;
  }
  if (!best) throw new PhotoError("unreadable_photo");
  return best;
}
