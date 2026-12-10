"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";

export type FormState = { error?: string; success?: string };

/** Contract: create_league(p_name, p_time_zone, p_habits[]) -> league uuid. */
export async function createLeague(_prev: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_league", {
    p_name: String(form.get("name") ?? ""),
    p_time_zone: String(form.get("time_zone") ?? ""),
    p_habits: form.getAll("habits").map(String),
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/");
  redirect(`/league/${data as string}`);
}

/** Contract: join_league(p_token) -> league uuid (idempotent for members). */
export async function joinLeague(token: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_league", { p_token: token });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/");
  redirect(`/league/${data as string}`);
}

/** Contract: rotate_invite(p_league_id) -> new token. Creator only. */
export async function rotateInvite(leagueId: string): Promise<ActionResult<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rotate_invite", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: data as string };
}

export async function updateDisplayName(_prev: FormState, form: FormData): Promise<FormState> {
  const name = String(form.get("display_name") ?? "").trim();
  if (!name || name.length > 40) return { error: "Display names need 1–40 characters." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: friendlyError("not_authenticated") };
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: name })
    .eq("id", auth.user.id);
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/", "layout");
  return { success: "Looking good. Your name is saved." };
}
