"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { siteOrigin } from "@/lib/site";

export type AuthState = { error?: string; notice?: string };

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email or password is incorrect." };
  redirect(safeNext(field(form, "next")));
}

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = field(form, "email");
  const password = String(form.get("password") ?? "");
  const displayName = field(form, "display_name");
  const next = safeNext(field(form, "next"));
  if (!email || !password) return { error: "Enter an email and password." };
  if (password.length < 8) return { error: "Use a password of at least 8 characters." };
  if (!displayName || displayName.length > 40) {
    return { error: "Choose a display name (1–40 characters)." };
  }

  const supabase = await createClient();
  const origin = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: error.message };
  if (!data?.session) {
    return { notice: "Check your email to confirm your account, then sign in." };
  }
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
