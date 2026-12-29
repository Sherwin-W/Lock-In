/** Only allow same-origin relative redirects after sign-in. */
export function safeNext(next: string | null | undefined): string {
  // Browsers drop control characters and read "\" as "/", so "/<tab>/evil.com"
  // would otherwise become "//evil.com".
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) {
    return "/";
  }
  return next;
}
