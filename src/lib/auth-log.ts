type AuthErrorLike = { name?: string; code?: string; status?: number };

/**
 * One JSON line per authentication failure, searchable in the Vercel logs as
 * "auth_failure". Never pass or add messages, emails, tokens or codes: the
 * error's own message is left out because Supabase puts addresses in some.
 */
export function logAuthFailure(stage: string, error: unknown) {
  const e = (error ?? {}) as AuthErrorLike;
  console.warn(
    JSON.stringify({ event: "auth_failure", stage, name: e.name, code: e.code, status: e.status }),
  );
}
