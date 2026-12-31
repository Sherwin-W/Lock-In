/** What a check-in may be made of. The database and storage bucket enforce the hard limits too (see the proof_media migration). */
export const VIDEO = {
  maxSeconds: 15,
  /** 720p: 1280 on the long side, 720 on the short one. */
  longEdge: 1280,
  shortEdge: 720,
  maxFps: 30,
  /** What we aim for when shrinking; most 15-second clips land at 2–4 MB. */
  targetBytes: 3.4 * 1024 * 1024,
  maxBitrate: 2_200_000,
  audioBitrate: 96_000,
  hardBytes: 5 * 1024 * 1024,
  /** Largest original we try to open. */
  sourceBytes: 400 * 1024 * 1024,
} as const;

export const PHOTO = { longEdge: 1600, targetBytes: 500 * 1024, hardBytes: 3 * 1024 * 1024 } as const;
export const THUMB = { edge: 400, hardBytes: 256 * 1024 } as const;

/** Containers round durations up a little. */
export const MAX_VIDEO_MS = VIDEO.maxSeconds * 1000 + 500;

/** Bits per second that keep a clip near the target size. */
export function videoBitrate(seconds: number) {
  const room = (VIDEO.targetBytes * 8) / Math.max(1, seconds) - VIDEO.audioBitrate;
  return Math.round(Math.min(VIDEO.maxBitrate, Math.max(400_000, room)));
}

/** Fit inside 720p in either direction, keeping the shape. Encoders need even numbers. */
export function fitVideo(width: number, height: number) {
  const long = Math.max(width, height), short = Math.min(width, height);
  const k = Math.min(1, VIDEO.longEdge / long, VIDEO.shortEdge / short);
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(width), height: even(height) };
}
