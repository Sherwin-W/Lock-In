"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isTransient } from "@/lib/supabase/options";
import { logAuthFailure } from "@/lib/auth-log";
import { safeNext } from "@/lib/safe-next";
import { siteOrigin } from "@/lib/site";
import { authMessage } from "./messages";

export type AuthState = {
  error?: string;
  notice?: string;
  /** Echoed back so the form keeps it. The password never is. */
  email?: string;
  /** That address already has an account, so the form should switch to signing in. */
  existing?: boolean;
};

const MIN_PASSWORD = 8;

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

async function callbackUrl(next: string) {
  return `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}`;
}

/** The login form's single action; the pressed button says what to do. */
export async function authenticate(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  if (!email) return { error: "Enter your email." };
  switch (form.get("intent")) {
    case "signup":
      return signUp(email, form);
    case "forgot":
      return requestReset(email);
    default:
      return signIn(email, form);
  }
}

async function signIn(email: string, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (!password) return { email, error: "Enter your password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    logAuthFailure("sign_in", error);
    return { email, error: authMessage(error) };
  }
  redirect(safeNext(field(form, "next")));
}

async function signUp(email: string, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  const displayName = field(form, "display_name");
  const next = safeNext(field(form, "next"));
  if (password.length < MIN_PASSWORD) {
    return { email, error: `Use a password of at least ${MIN_PASSWORD} characters.` };
  }
  if (!displayName || displayName.length > 40) {
    return { email, error: "Choose a display name (1–40 characters)." };
  }

  const supabase = await createClient();
  // "Confirm email" is off in Supabase, so this also signs the new user in. A
  // database trigger creates their profile in the same transaction.
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } },
  });
  if (error) {
    logAuthFailure("sign_up", error);
    return { email, error: authMessage(error), existing: error.code === "user_already_exists" };
  }
  if (!data?.session) {
    // Only happens if "Confirm email" is switched back on.
    logAuthFailure("sign_up", { code: "no_session_confirm_email_enabled" });
    return { email, error: "We couldn't finish setting up your account. Please try again later." };
  }
  if (wasAlreadyRegistered(data.user)) {
    // Supabase activates an old unconfirmed account here and hands over a session
    // without checking the password, which it leaves unchanged. Check it ourselves.
    const { error: mismatch } = await supabase.auth.signInWithPassword({ email, password });
    if (mismatch) {
      logAuthFailure("sign_up_existing", mismatch);
      await endSession(supabase);
      const wrong = mismatch.code === "invalid_credentials";
      return { email, error: authMessage(wrong ? { code: "user_already_exists" } : mismatch), existing: wrong };
    }
  }
  redirect(next);
}

/** New accounts are confirmed as they are created; a gap means the row is older. */
function wasAlreadyRegistered(account: object | null) {
  const user = account as { created_at?: string; email_confirmed_at?: string } | null;
  return Date.parse(user?.email_confirmed_at ?? "") - Date.parse(user?.created_at ?? "") > 5000;
}

// Always answers the same way, so it can't be used to find out who has an
// account. Only "couldn't reach the service" is reported.
async function requestReset(email: string): Promise<AuthState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: await callbackUrl("/reset-password"),
  });
  if (error) {
    logAuthFailure("request_reset", error);
    if (isTransient(error)) return { email, error: authMessage(error) };
  }
  return { email, notice: "If there's an account for that address, a reset link is on its way." };
}

export async function updatePassword(_prev: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < MIN_PASSWORD) {
    return { error: `Use a password of at least ${MIN_PASSWORD} characters.` };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    logAuthFailure("update_password", error);
    return { error: authMessage(error) };
  }
  return { notice: "Password changed. You're signed in." };
}

export type ResetLinkState = { error?: string };

/** Runs from a button press, so mail scanners that open links can't use them up. */
export async function openResetLink(tokenHash: string): Promise<ResetLinkState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
  if (error) {
    logAuthFailure("open_reset_link", error);
    return { error: isTransient(error) ? authMessage(error) : "That link has expired or was already used." };
  }
  redirect("/reset-password");
}

/** End this device's session only; Supabase's default would end them all. */
async function endSession(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (!error) return;
  // Must work on this device even when Supabase can't be reached.
  logAuthFailure("sign_out", error);
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (/^sb-.+-auth-token(\.\d+)?$/.test(name)) store.delete(name);
  }
}

export async function signOut() {
  await endSession(await createClient());
  redirect("/login");
}
