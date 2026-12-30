import "server-only";
import { cleanAvatar } from "@/features/avatar/image-bytes";
import type { AvatarMap, AvatarRef } from "@/features/avatar/store";
import type { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const BUCKET = "avatars";
const URL_SECONDS = 60 * 60;

async function sign(supabase: Supabase, paths: string[]): Promise<Record<string, string>> {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, URL_SECONDS);
  return Object.fromEntries((data ?? []).flatMap((row) => (row.path && row.signedUrl ? [[row.path, row.signedUrl]] : [])));
}

/**
 * Pictures of the caller and everyone who shares a league with them. Null when
 * they can't be loaded: pictures are decoration and must never break a page.
 */
export async function loadAvatars(supabase: Supabase): Promise<AvatarMap | null> {
  try {
    const { data, error } = await supabase.rpc("visible_avatars", {});
    if (error) return null;
    const rows = (data ?? []) as { user_id: string; path: string }[];
    if (!rows.length) return {};
    const urls = await sign(supabase, rows.map((r) => r.path));
    return Object.fromEntries(rows.map((r) => [r.user_id, { path: r.path, url: urls[r.path] ?? "" }]));
  } catch {
    return null;
  }
}

/** Best effort: whatever stays behind is listed again next time (see set_avatar). */
async function discard(supabase: Supabase, paths: string[]) {
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths).catch(() => {});
}

/** Upload first, switch the profile second, delete the old file last. */
export async function saveAvatar(supabase: Supabase, userId: string, upload: Uint8Array): Promise<ActionResult<AvatarRef>> {
  const picture = cleanAvatar(upload);
  if (!picture) return { ok: false, error: friendlyError("invalid_avatar") };
  const path = `${userId}/${crypto.randomUUID()}.${picture.ext}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET)
    .upload(path, new Blob([picture.bytes], { type: picture.type }), { contentType: picture.type, upsert: false });
  if (uploadError) return { ok: false, error: friendlyError("avatar_failed") };

  const { data, error } = await supabase.rpc("set_avatar", { p_path: path });
  if (error) {
    // If it did go through and only the reply was lost, storage refuses this.
    await discard(supabase, [path]);
    return { ok: false, error: friendlyError("avatar_failed") };
  }
  await discard(supabase, (data as { obsolete: string[] }).obsolete);
  return { ok: true, data: { path, url: (await sign(supabase, [path]))[path] ?? "" } };
}

export async function removeAvatar(supabase: Supabase): Promise<ActionResult<null>> {
  const { data, error } = await supabase.rpc("set_avatar", { p_path: null });
  if (error) return { ok: false, error: friendlyError("avatar_remove_failed") };
  await discard(supabase, (data as { obsolete: string[] }).obsolete);
  return { ok: true, data: null };
}
