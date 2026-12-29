import { isAuthRetryableFetchError } from "@supabase/supabase-js";

/**
 * Session cookies are only ever read on the server (there is no browser
 * Supabase client), so scripts don't need access to them. Lifetime comes from
 * @supabase/ssr: 400 days, renewed at every token refresh.
 */
const cookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.VERCEL === "1", // local builds run on plain http
};

/**
 * auth-js retries server errors but deletes the stored session when a refresh is
 * rate limited (429). That says nothing about the session, so report it as 503
 * ("try later") to keep people signed in.
 */
async function sessionSafeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status !== 429) return res;
  const url = new URL(input instanceof Request ? input.url : input);
  const method = init?.method ?? "GET";
  const checksSession =
    (method === "GET" && url.pathname.endsWith("/auth/v1/user")) ||
    (url.pathname.endsWith("/auth/v1/token") && url.searchParams.get("grant_type") === "refresh_token");
  return checksSession ? new Response(null, { status: 503 }) : res;
}

export const clientOptions = { cookieOptions, global: { fetch: sessionSafeFetch } };

/** Supabase couldn't be reached: the session is unknown, not invalid. */
export const isTransient = (error: unknown) => isAuthRetryableFetchError(error);
