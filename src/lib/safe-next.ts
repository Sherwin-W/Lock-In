/** Only allow same-origin relative redirects after sign-in. */
export function safeNext(next: string | null | undefined): string {
  // Browsers drop control characters and read "\" as "/", so "/<tab>/evil.com"
  // would otherwise become "//evil.com".
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) {
    return "/";
  }
  return next;
}

/**
 * Destination from an email template's {{ .RedirectTo }}: the full callback URL
 * we gave Supabase, with the real destination in its own `next`. Only a path is
 * ever returned, so the host in the link can't send anyone elsewhere.
 */
export function nextFromRedirectTo(redirectTo: string | null | undefined): string {
  if (!redirectTo || redirectTo.startsWith("/")) return safeNext(redirectTo);
  try {
    return safeNext(new URL(redirectTo).searchParams.get("next"));
  } catch {
    return "/";
  }
}
