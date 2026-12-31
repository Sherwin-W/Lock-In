"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { revalidatePath } from "next/cache";
import { removeProofs, signProofUrls } from "@/lib/proofs";
import type { EmojiReaction, Reactions } from "@/features/review/types";
import type { Activity, CalendarMonth, Friend, MyStats, WeekRecap } from "./types";

/** Contract: my_stats(p_league_id) -> MyStats. */
export async function getMyStats(leagueId: string): Promise<ActionResult<MyStats>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_stats", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as MyStats };
}

/** Contract: my_friends() -> Friend[]. */
export async function getMyFriends(): Promise<ActionResult<Friend[]>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_friends", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as Friend[] };
}

/** Contract: member_stats(p_league_id, p_user_id) -> MyStats & { display_name }. Raises stats_private. */
export async function getMemberStats(leagueId: string, userId: string): Promise<ActionResult<MyStats>> {
  const client = await createClient();
  const { data, error } = await client.rpc("member_stats", { p_league_id: leagueId, p_user_id: userId });
  if (error) return { ok: false, error: error.message.includes("stats_private") ? "stats_private" : friendlyError(error.message) };
  return { ok: true, data: data as MyStats };
}

/** Contract: set_habit_pillar(p_habit_id, p_pillar | null). */
export async function setHabitPillar(habitId: string, pillar: string | null): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("set_habit_pillar", { p_habit_id: habitId, p_pillar: pillar });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: set_hexagon_public(p_public) -> boolean. */
export async function setHexagonPublic(value: boolean): Promise<ActionResult<boolean>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_hexagon_public", { p_public: value });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as boolean };
}

/** Contract: react_to_proof(p_checkin_id, p_vote: 1 | -1 | 0) -> Reactions. */
export async function reactToProof(checkinId: string, vote: 1 | -1 | 0): Promise<ActionResult<Reactions>> {
  const client = await createClient();
  const { data, error } = await client.rpc("react_to_proof", { p_checkin_id: checkinId, p_vote: vote });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as Reactions };
}

/** Contract: transfer_league(p_league_id, p_new_owner). */
export async function transferLeague(leagueId: string, newOwner: string): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("transfer_league", { p_league_id: leagueId, p_new_owner: newOwner });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

/**
 * Contract: delete_league(p_league_id, p_confirm) -> { removed_paths }.
 * Then removes the photo files and the temporary delete grants.
 */
export async function deleteLeague(leagueId: string, confirm: string): Promise<ActionResult> {
  const client = await createClient();
  const { data, error } = await client.rpc("delete_league", { p_league_id: leagueId, p_confirm: confirm });
  if (error) return { ok: false, error: friendlyError(error.message) };
  await cleanUp(client, data);
  revalidatePath("/");
  return { ok: true, data: undefined };
}

/** Deletes storage files a league function handed back, then the temporary grants. */
async function cleanUp(client: Awaited<ReturnType<typeof createClient>>, data: unknown) {
  const paths = (data as { removed_paths?: string[] } | null)?.removed_paths ?? [];
  if (!paths.length) return;
  await removeProofs(client, paths);
  await client.rpc("forget_deleted_paths", { p_paths: paths });
}

/** Contract: leave_league(p_league_id) -> { removed_paths }. Hosts must transfer first. */
export async function leaveLeague(leagueId: string): Promise<ActionResult> {
  const client = await createClient();
  const { data, error } = await client.rpc("leave_league", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  await cleanUp(client, data);
  revalidatePath("/");
  return { ok: true, data: undefined };
}

/** Contract: remove_member(p_league_id, p_user_id) -> { removed_paths }. Host only; renews the invite. */
export async function removeMember(leagueId: string, userId: string): Promise<ActionResult> {
  const client = await createClient();
  const { data, error } = await client.rpc("remove_member", { p_league_id: leagueId, p_user_id: userId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  await cleanUp(client, data);
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

type HabitEdit = { kind: "rename_league"; name: string } | { kind: "add"; label: string }
  | { kind: "rename"; habitId: string; label: string } | { kind: "retire"; habitId: string };

/** Host edits: rename_league, add_habit, rename_habit, retire_habit. */
export async function editLeague(leagueId: string, edit: HabitEdit): Promise<ActionResult> {
  const client = await createClient();
  const { error } = edit.kind === "rename_league" ? await client.rpc("rename_league", { p_league_id: leagueId, p_name: edit.name })
    : edit.kind === "add" ? await client.rpc("add_habit", { p_league_id: leagueId, p_label: edit.label })
    : edit.kind === "rename" ? await client.rpc("rename_habit", { p_habit_id: edit.habitId, p_label: edit.label })
    : await client.rpc("retire_habit", { p_habit_id: edit.habitId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

/** Contract: set_checkin_caption(p_checkin_id, p_caption) -> text | null. */
export async function setCaption(checkinId: string, caption: string): Promise<ActionResult<string | null>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_checkin_caption", { p_checkin_id: checkinId, p_caption: caption });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data as string | null) ?? null };
}

/** Contract: set_rest_day(p_league_id, p_date, p_rest) -> { rest_today, rest_left }. */
export async function setRestDay(leagueId: string, date: string, rest: boolean): Promise<ActionResult<{ rest_today: boolean; rest_left: number }>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_rest_day", { p_league_id: leagueId, p_date: date, p_rest: rest });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as { rest_today: boolean; rest_left: number } };
}

/** Contract: toggle_proof_emoji(p_checkin_id, p_emoji) -> EmojiReaction[]. */
export async function toggleEmoji(checkinId: string, emoji: string): Promise<ActionResult<EmojiReaction[]>> {
  const client = await createClient();
  const { data, error } = await client.rpc("toggle_proof_emoji", { p_checkin_id: checkinId, p_emoji: emoji });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as EmojiReaction[] };
}

/** Contract: my_activity() -> Activity. */
export async function getActivity(): Promise<ActionResult<Activity>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_activity", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as Activity };
}

export async function markActivitySeen(): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("mark_activity_seen", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: my_calendar(p_league_id, p_month) -> CalendarMonth, with signed photo URLs. */
export async function getCalendar(leagueId: string, month: string): Promise<ActionResult<CalendarMonth>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_calendar", { p_league_id: leagueId, p_month: month });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const cal = data as CalendarMonth;
  /** The picture for a small square: never a whole video. */
  const small = (c: CalendarMonth["checkins"][number]) => c.thumb ?? (c.kind === "video" ? null : c.path);
  const urls = await signProofUrls(client, cal.checkins.map(small));
  return { ok: true, data: { ...cal, checkins: cal.checkins.map((c) => ({ ...c, url: urls[small(c) ?? ""] })) } };
}

/** Contract: my_week_recap(p_league_id) -> WeekRecap. */
export async function getWeekRecap(leagueId: string): Promise<ActionResult<WeekRecap>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_week_recap", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as WeekRecap };
}
