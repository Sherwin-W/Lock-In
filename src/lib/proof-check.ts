import "server-only";
import { readImageSize, sniffImage } from "@/features/avatar/image-bytes";
import { MAX_VIDEO_MS, PHOTO, THUMB, VIDEO } from "@/features/media/limits";
import { blobSource, readMp4, type Source } from "@/features/media/mp4";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Reads parts of a stored file without downloading all of it. */
async function openStored(supabase: Supabase, bucket: string, path: string): Promise<Source | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrls([path], 60);
  const url = data?.[0]?.signedUrl;
  if (!url) return null;
  if (url.startsWith("/")) { // local mode keeps files in its own database
    const { data: file } = await supabase.storage.from(bucket).download(path);
    return file ? blobSource(file) : null;
  }
  const part = async (start: number, end: number) => fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const probe = await part(0, 16);
  const size = Number(probe.headers.get("content-range")?.split("/")[1]);
  await probe.body?.cancel();
  if (probe.status !== 206 || !Number.isFinite(size)) return null;
  return { size, async read(start, end) {
    const res = await part(start, end);
    if (res.status !== 206) throw new Error("storage_range");
    return new Uint8Array(await res.arrayBuffer());
  } };
}

async function checkPicture(file: Source, maxEdge: number, maxBytes: number) {
  if (!file.size || file.size > maxBytes) return null;
  const head = await file.read(0, Math.min(file.size, 128 * 1024));
  const size = sniffImage(head) === "jpeg" ? readImageSize(head) : null;
  return size && Math.max(size.width, size.height) <= maxEdge && Math.min(size.width, size.height) > 0 ? size : null;
}

export type Checked = { width: number; height: number; duration_ms: number | null };

/** What an upload really is, from its own bytes. An error code when it can't be used as proof. */
export async function checkUpload(supabase: Supabase, bucket: string, path: string, thumb: string): Promise<{ ok: true; media: Checked } | { ok: false; error: string }> {
  const refuse = (error: string) => ({ ok: false as const, error });
  try {
    const [file, small] = await Promise.all([openStored(supabase, bucket, path), openStored(supabase, bucket, thumb)]);
    if (!file || !small) return refuse("upload_failed");
    if (!(await checkPicture(small, THUMB.edge, THUMB.hardBytes))) return refuse("invalid_photo");
    if (!path.endsWith(".mp4")) {
      const size = await checkPicture(file, PHOTO.longEdge, PHOTO.hardBytes);
      return size ? { ok: true, media: { ...size, duration_ms: null } } : refuse("invalid_photo");
    }
    if (file.size > VIDEO.hardBytes) return refuse("video_too_big");
    const v = await readMp4(file);
    if (!v || v.fragmented || v.hasLocation || v.durationMs < 1 || !/^avc[13]$/.test(v.videoCodec) || (v.audioCodec && v.audioCodec !== "mp4a")) return refuse("invalid_video");
    if (v.durationMs > MAX_VIDEO_MS) return refuse("video_too_long");
    if (Math.max(v.width, v.height) > VIDEO.longEdge || Math.min(v.width, v.height) > VIDEO.shortEdge) return refuse("invalid_video");
    return { ok: true, media: { width: v.width, height: v.height, duration_ms: v.durationMs } };
  } catch { return refuse("upload_failed"); }
}
