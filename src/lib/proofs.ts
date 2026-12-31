import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { checkUpload, type Checked } from "@/lib/proof-check";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const PROOF_BUCKET = "proofs";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^([0-9a-f-]{36})\/([0-9a-f-]{36})\/([0-9a-f-]{36})(-t\.jpg|\.jpg|\.mp4)$/;
const MAX_BYTES = 3 * 1024 * 1024;

/** Where the phone sends one file, straight to storage. Works once, and only for this path. */
export type UploadSlot = { path: string; url: string; type: "image/jpeg" | "video/mp4" };

/**
 * Two one-time upload addresses: the photo or video, and its thumbnail. Storage
 * checks (as the signed-in user) that this is their own folder in a league of theirs.
 */
export async function openUpload(supabase: Supabase, leagueId: string, kind: "photo" | "video"): Promise<{ ok: true; file: UploadSlot; thumb: UploadSlot } | { ok: false; error: string }> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "not_authenticated" };
  if (!UUID.test(leagueId)) return { ok: false, error: "not_a_member" };
  await sweep(supabase, leagueId);
  const base = `${leagueId}/${auth.user.id}/${crypto.randomUUID()}`;
  const slot = async (path: string, type: UploadSlot["type"]) => {
    const { data } = await supabase.storage.from(PROOF_BUCKET).createSignedUploadUrl(path);
    return data ? { path, type, url: data.signedUrl } : null;
  };
  const [file, thumb] = await Promise.all([
    kind === "video" ? slot(`${base}.mp4`, "video/mp4") : slot(`${base}.jpg`, "image/jpeg"),
    slot(`${base}-t.jpg`, "image/jpeg"),
  ]);
  return file && thumb ? { ok: true, file, thumb } : { ok: false, error: "upload_failed" };
}

/** Files from check-ins that were never finished, a day or more ago. */
async function sweep(supabase: Supabase, leagueId: string) {
  try {
    const { data } = await supabase.rpc("abandoned_proofs", { p_league_id: leagueId });
    await removeProofs(supabase, (data ?? []) as string[]);
  } catch { /* housekeeping only */ }
}

/** The files behind a finished upload, checked: ours by name, and what they claim to be by content. */
export async function readUpload(supabase: Supabase, leagueId: string, path: string): Promise<{ ok: true; path: string; thumb: string; media: Checked } | { ok: false; error: string }> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "not_authenticated" };
  const m = PATH.exec(path);
  if (!m || m[1] !== leagueId || m[2] !== auth.user.id || m[4] === "-t.jpg") return { ok: false, error: "invalid_photo" };
  const thumb = `${m[1]}/${m[2]}/${m[3]}-t.jpg`;
  const checked = await checkUpload(supabase, PROOF_BUCKET, path, thumb);
  return checked.ok ? { ok: true, path, thumb, media: checked.media } : checked;
}

/** Both files of an upload that isn't wanted after all. Storage keeps anything a check-in uses. */
export async function dropUpload(supabase: Supabase, path: string) {
  const m = PATH.exec(path);
  if (m) await removeProofs(supabase, [path, `${m[1]}/${m[2]}/${m[3]}-t.jpg`]);
}

export type UploadedProof = {
  path: string;
  hash: string;
  takenLocal: string | null;
  offsetMin: number | null;
};

/** Capture time and fingerprint as the phone read them, or nothing if malformed. */
export function readClaims(raw: { hash?: unknown; takenLocal?: unknown; offsetMin?: unknown }) {
  const taken = String(raw.takenLocal ?? ""), offset = String(raw.offsetMin ?? ""), hash = String(raw.hash ?? "");
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  return { hash, takenLocal: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(taken) ? taken : null, offsetMin: /^-?\d{1,3}$/.test(offset) ? Number(offset) : null };
}

/**
 * Appeal photos: validate the fields of a form and upload the photo into
 * <league>/<user>/<random>.jpg as the signed-in user (storage RLS applies).
 * Returns an error code on failure.
 */
export async function uploadProof(
  supabase: Supabase,
  leagueId: string,
  form: FormData,
): Promise<{ ok: true; proof: UploadedProof } | { ok: false; error: string }> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: "not_authenticated" };

  const photo = form.get("photo");
  const claims = readClaims({ hash: form.get("hash"), takenLocal: form.get("taken_local"), offsetMin: form.get("taken_offset") });
  if (!UUID.test(leagueId) || !(photo instanceof Blob) || photo.size === 0 || photo.size > MAX_BYTES
      || photo.type !== "image/jpeg" || !claims) {
    return { ok: false, error: "invalid_photo" };
  }
  const path = `${leagueId}/${auth.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(path, photo, { contentType: "image/jpeg", upsert: false });
  if (error) return { ok: false, error: "upload_failed" };
  return { ok: true, proof: { path, ...claims } };
}

export async function removeProofs(supabase: Supabase, paths: string[]) {
  if (paths.length) await supabase.storage.from(PROOF_BUCKET).remove(paths);
}

/** Short-lived signed URLs for proof the user can see (league members), all in one request. */
export async function signProofUrls(supabase: Supabase, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  if (!wanted.length) return {};
  const { data } = await supabase.storage.from(PROOF_BUCKET).createSignedUrls(wanted, 60 * 60);
  const urls: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) urls[row.path] = row.signedUrl;
  return urls;
}
