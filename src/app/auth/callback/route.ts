import { NextResponse, type NextRequest } from "next/server";
import { logAuthFailure } from "@/lib/auth-log";
import { createClient } from "@/lib/supabase/server";
import { isTransient } from "@/lib/supabase/options";
import { safeNext } from "@/lib/safe-next";
import { siteOrigin } from "@/lib/site";

// Landing for links in Supabase's default emails (PKCE). Supabase has already
// verified the link by now; the code only turns that into a session, which
// needs the cookie of the browser that started the flow.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const next = safeNext(params.get("next"));
  const origin = await siteOrigin();

  const go = (path: string) =>
    NextResponse.redirect(`${origin}${path}`, { headers: { "Cache-Control": "private, no-store" } });
  const toLogin = (notice: string) => go(`/login?${new URLSearchParams({ notice, next })}`);

  if (!code) {
    const reported = params.get("error_code") ?? "";
    logAuthFailure("callback_link", { code: /^[a-z_]{1,64}$/.test(reported) ? reported : "missing_code" });
    return toLogin("link_expired");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) return go(next);

  logAuthFailure("callback_exchange", error);
  if (isTransient(error)) return toLogin("unreachable");
  // Opened in another browser. The email itself is confirmed, so a password
  // sign-in works; a reset can't continue without a session.
  return toLogin(next === "/reset-password" ? "reset_other_browser" : "confirmed");
}
