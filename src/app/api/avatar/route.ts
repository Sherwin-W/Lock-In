import { NextResponse } from "next/server";
import { AVATAR_MAX_BYTES } from "@/features/avatar/image-bytes";
import { removeAvatar, saveAvatar } from "@/lib/avatars";
import { friendlyError, type ActionResult } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";
import { isTransient } from "@/lib/supabase/options";

// Your own profile picture. A route rather than a server action so the browser
// can show upload progress. Other sites can't call it with your session: the
// cookie is SameSite=Lax, and neither an image body nor DELETE is a "simple"
// cross-origin request.
export const dynamic = "force-dynamic";

const reply = (result: ActionResult<unknown>, status = result.ok ? 200 : 422) =>
  NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (code: string, status: number) => reply({ ok: false, error: friendlyError(code) }, status);

async function asUser(work: (supabase: Awaited<ReturnType<typeof createClient>>, userId: string) => Promise<NextResponse>) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return await work(supabase, data.user.id);
    return isTransient(error) ? refuse("connection_lost", 503) : refuse("not_authenticated", 401);
  } catch {
    return refuse("avatar_failed", 500);
  }
}

export async function POST(request: Request) {
  if (!/^image\/(webp|jpeg)$/.test(request.headers.get("content-type") ?? "")) return refuse("invalid_avatar", 415);
  if (Number(request.headers.get("content-length") ?? 0) > AVATAR_MAX_BYTES) return refuse("photo_too_big", 413);
  return asUser(async (supabase, userId) => reply(await saveAvatar(supabase, userId, new Uint8Array(await request.arrayBuffer()))));
}

export async function DELETE() {
  return asUser(async (supabase) => reply(await removeAvatar(supabase)));
}
