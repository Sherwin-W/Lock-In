import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalMode, LOCAL_SESSION_COOKIE } from "@/lib/local/mode";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { logAuthFailure } from "@/lib/auth-log";
import { clientOptions, isTransient } from "@/lib/supabase/options";

// Paths reachable without a session. /invite/* handles auth itself so the
// token survives the sign-in round trip.
const PUBLIC_PREFIXES = ["/login", "/auth", "/invite"];

// auth-js retries a failing refresh for ~25s, about as long as Vercel lets
// middleware run. If the refresh lands after we stop waiting, nothing is lost:
// Supabase still accepts the previous refresh token.
const SESSION_CHECK_MS = 8000;

/** A different response must still carry the refreshed (or cleared) session cookies. */
function withSession(target: NextResponse, source: NextResponse) {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie);
  for (const name of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(name);
    if (value) target.headers.set(name, value);
  }
  return target;
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname, search } = request.nextUrl;
  // These endpoints enforce their own session/RLS checks and never exist in production.
  if (pathname === "/api/local" || pathname.startsWith("/api/local/")) {
    return isLocalMode() ? response : new NextResponse(null, { status: 404 });
  }
  // Endpoints answer signed-out callers with their own 401, not a login page.
  const isApi = pathname.startsWith("/api/");
  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (isLocalMode()) {
    if (!request.cookies.has(LOCAL_SESSION_COOKIE) && !isPublic && !isApi) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      ...clientOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
        },
      },
    },
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const {
    data: { user },
    error,
  } = await Promise.race([
    supabase.auth.getUser(),
    new Promise<{ data: { user: null }; error: Error }>((resolve) => {
      timer = setTimeout(
        () => resolve({ data: { user: null }, error: new AuthRetryableFetchError("session check timed out", 0) }),
        SESSION_CHECK_MS,
      );
    }),
  ]);
  clearTimeout(timer);

  // Supabase is unreachable, so we can't tell whether the session is good. Keep
  // the cookies and ask to retry; sending people to /login would look like a
  // sign-out. Actions and auth links go on and report their own errors.
  if (isTransient(error)) {
    logAuthFailure("session_check", error);
    if (request.method !== "GET" || pathname.startsWith("/auth/")) return NextResponse.next({ request });
    return NextResponse.rewrite(new URL("/offline.html", request.url), {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (!user && !isPublic && !isApi) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return withSession(NextResponse.redirect(url), response);
  }
  return response;
}

export const config = {
  // The PWA files are static and hold no user data. The browser fetches them
  // without a session, so they skip auth (and session refresh) entirely.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon\\.svg$|manifest\\.webmanifest$|sw\\.js$|version\\.json$|offline\\.html$|icons/).*)",
  ],
};
