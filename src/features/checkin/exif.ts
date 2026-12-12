/**
 * Pure EXIF helpers. The phone reads the capture time; the database decides
 * which league day it belongs to (see submit_checkin / proof_taken_at).
 */

export type CaptureTime = {
  /** Wall-clock capture time, "YYYY-MM-DDTHH:MM:SS", or null if the photo has none. */
  takenLocal: string | null;
  /** Minutes east of UTC from the photo, or null (league time zone is assumed). */
  offsetMin: number | null;
};

/** EXIF "2026:12:08 14:20:11" -> "2026-12-08T14:20:11"; null if missing or bogus. */
export function parseExifDateTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const ok =
    Number(y) >= 1970 &&
    Number(mo) >= 1 && Number(mo) <= 12 &&
    Number(d) >= 1 && Number(d) <= 31 &&
    Number(h) <= 23 && Number(mi) <= 59 && Number(s) <= 59;
  return ok ? `${y}-${mo}-${d}T${h}:${mi}:${s}` : null;
}

/** EXIF offset "+05:30" / "-07:00" -> minutes east of UTC; null if missing or bogus. */
export function parseExifOffset(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  if (minutes > 14 * 60 || Number(m[3]) > 59) return null;
  return m[1] === "-" ? -minutes : minutes;
}

/** EXIF tags we ask exifr for. ModifyDate is deliberately ignored (edits change it). */
export const CAPTURE_TAGS = [
  "DateTimeOriginal",
  "CreateDate",
  "OffsetTimeOriginal",
  "OffsetTimeDigitized",
  "OffsetTime",
] as const;

export function readCaptureTime(tags: Record<string, unknown> | null | undefined): CaptureTime {
  const original = parseExifDateTime(tags?.DateTimeOriginal);
  const takenLocal = original ?? parseExifDateTime(tags?.CreateDate);
  if (!takenLocal) return { takenLocal: null, offsetMin: null };
  const offsetMin = original
    ? parseExifOffset(tags?.OffsetTimeOriginal) ?? parseExifOffset(tags?.OffsetTime)
    : parseExifOffset(tags?.OffsetTimeDigitized) ?? parseExifOffset(tags?.OffsetTime);
  return { takenLocal, offsetMin };
}
