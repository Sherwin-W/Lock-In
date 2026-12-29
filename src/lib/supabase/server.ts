import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isLocalMode } from "@/lib/local/mode";
import { clientOptions } from "./options";

export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local.",
    );
  }
  return { url, key };
}

/** Per-request client acting as the signed-in user (anon key + session cookie). */
export async function createClient() {
  if (isLocalMode()) {
    const { createLocalClient } = await import("@/lib/local/client");
    return createLocalClient();
  }
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    ...clientOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component; the middleware refreshes the session.
        }
      },
    },
  });
}

/** The verified user for this request, or null. */
export async function getUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}
