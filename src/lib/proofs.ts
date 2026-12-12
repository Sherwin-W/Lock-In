import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const PROOF_BUCKET = "proofs";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 3 * 1024 * 1024;

export type UploadedProof = {
  path: string;
  hash: string;
  takenLocal: string | null;
  offsetMin: number | null;
};

/**
 * Validate the proof fields from a form and upload the photo into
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
  const hash = String(form.get("hash") ?? "");
  const takenRaw = String(form.get("taken_local") ?? "");
  const offsetRaw = String(form.get("taken_offset") ?? "");
  if (!UUID.test(leagueId) || !(photo instanceof Blob) || photo.size === 0 || photo.size > MAX_BYTES
      || photo.type !== "image/jpeg" || !/^[0-9a-f]{64}$/.test(hash)) {
    return { ok: false, error: "invalid_photo" };
  }
  const takenLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(takenRaw) ? takenRaw : null;
  const offsetMin = /^-?\d{1,3}$/.test(offsetRaw) ? Number(offsetRaw) : null;

  const path = `${leagueId}/${auth.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(path, photo, { contentType: "image/jpeg", upsert: false });
  if (error) return { ok: false, error: "upload_failed" };
  return { ok: true, proof: { path, hash, takenLocal, offsetMin } };
}

export async function removeProofs(supabase: Supabase, paths: string[]) {
  if (paths.length) await supabase.storage.from(PROOF_BUCKET).remove(paths);
}

/** Short-lived signed URLs for proof photos the user can see (league members). */
export async function signProofUrls(supabase: Supabase, paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(PROOF_BUCKET).createSignedUrls(paths, 60 * 60);
  const urls: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) urls[row.path] = row.signedUrl;
  return urls;
}
