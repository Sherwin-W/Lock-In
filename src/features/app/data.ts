"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/result";
import type { LeagueSnapshot } from "@/lib/league-snapshot";
import type { ChatSummary, MessagePage } from "@/features/messages/types";
import type { WinsPage } from "@/features/media/wins-actions";
import type { Activity, CalendarMonth, Friend, MyStats, WeekRecap } from "./types";

// Reads that run side by side (see /api/data) and give up instead of hanging, so
// a lost connection shows as an error or a retry, never as an endless spinner.
const GIVE_UP_MS = 12_000;

async function call<T>(name: string, params: Record<string, string>, post = false): Promise<ActionResult<T>> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), GIVE_UP_MS);
  try {
    const res = await fetch(`/api/data/${name}${post ? "" : `?${new URLSearchParams(params)}`}`, {
      cache: "no-store", signal: stop.signal,
      ...(post ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) } : {}),
    });
    return await res.json() as ActionResult<T>;
  } finally { clearTimeout(timer); }
}

export const getLeagueSnapshot = (league: string) => call<LeagueSnapshot>("snapshot", { league });
export const getMyStats = (league: string) => call<MyStats>("stats", { league });
export const getMyFriends = () => call<Friend[]>("friends", {});
export const getMemberStats = (league: string, user: string) => call<MyStats>("member", { league, user });
export const getActivity = () => call<Activity>("activity", {});
export const getCalendar = (league: string, month: string) => call<CalendarMonth>("calendar", { league, month });
export const getWeekRecap = (league: string) => call<WeekRecap>("recap", { league });
export const getChats = () => call<ChatSummary[]>("chats", {});
export const fetchMessages = (chat: string, before?: string) => call<MessagePage>("messages", { chat, ...(before ? { before } : {}) });
export const markActivitySeen = () => call("activity-seen", {}, true);
/** Read up to this message; anything newer stays unread. */
export const markChatRead = (chat: string, message: string) => call("chat-read", { chat, message }, true);
export const getWins = (league: string, member: string | null, before?: { created_at: string; checkin_id: string }) =>
  call<WinsPage>("wins", { league, ...(member ? { member } : {}), ...(before ? { before: before.created_at, id: before.checkin_id } : {}) });
export const getMedia = (paths: string[]) => call<Record<string, string>>("media", { paths: paths.join() });

/**
 * Answers can now arrive out of order. `begin()` before a request (or a local
 * edit) returns a check that says whether it is still the newest one.
 */
export function useNewest() {
  const [begin] = useState(() => { let n = 0; return () => { const mine = ++n; return () => mine === n; }; });
  return begin;
}
