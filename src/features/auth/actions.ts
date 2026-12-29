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
  offerResend?: boolean;
  /** Sign-up went through: the next step is signing in, not signing up again. */
  signedUp?: boolean;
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
    case "resend":
      return resendConfirmation(email, form);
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
    return { email, error: authMessage(error), offerResend: error.code === "email_not_confirmed" };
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
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName }, emailRedirectTo: await callbackUrl(next) },
  });
  if (error) {
    logAuthFailure("sign_up", error);
    return { email, error: authMessage(error) };
  }
  if (!data?.session) {
    // Supabase answers the same for a new and an existing address, and for an
    // existing one it ignores the new password. Say so without saying which.
    return {
      email,
      offerResend: true,
      signedUp: true,
      notice:
        "Check your email for a confirmation link. You can open it on any device, then come back here and sign in. Already signed up with this address? Your original password still applies.",
    };
  }
  redirect(next);
}

// The next two always answer the same way, so they can't be used to find out
// who has an account. Only "couldn't reach the service" is reported.

async function resendConfirmation(email: string, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: await callbackUrl(safeNext(field(form, "next"))) },
  });
  if (error) {
    logAuthFailure("resend_confirmation", error);
    if (isTransient(error)) return { email, error: authMessage(error), offerResend: true };
  }
  return {
    email,
    offerResend: true,
    notice: "If that address still needs confirming, a new link is on its way. It can take a minute or two.",
  };
}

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

export type ConfirmState = { error?: string; done?: boolean };

/** Runs from a button press, so mail scanners that open links can't use them up. */
export async function confirmEmailLink(tokenHash: string, type: "email" | "recovery"): Promise<ConfirmState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    logAuthFailure(`confirm_${type}`, error);
    return { error: isTransient(error) ? authMessage(error) : "That link has expired or was already used." };
  }
  if (type === "recovery") redirect("/reset-password");
  return { done: true };
}

export async function signOut() {
  const supabase = await createClient();
  // "local" ends this device's session only; the default would end them all.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    // Signing out must work on this device even when Supabase can't be reached.
    logAuthFailure("sign_out", error);
    const store = await cookies();
    for (const { name } of store.getAll()) {
      if (/^sb-.+-auth-token(\.\d+)?$/.test(name)) store.delete(name);
    }
  }
  redirect("/login");
}
