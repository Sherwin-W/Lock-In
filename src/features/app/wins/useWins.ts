"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeedItem } from "@/features/review/types";
import { getMedia, getWins } from "../data";

type List = { items: FeedItem[]; more: boolean; state: "loading" | "ready" | "more" | "failed" };
type Kept = Record<string, { url: string; at: number }>;
const EVERYONE = "all";
/** Addresses last an hour. Reusing them is what lets the browser reuse the pictures. */
const KEEP_MS = 45 * 60_000;

/** Newest page on top of what was loaded before; anything missing from its range was removed. */
export function mergeNewest(page: FeedItem[], old: FeedItem[], more: boolean): FeedItem[] {
  const last = page[page.length - 1];
  if (!more || !last) return page;
  const ids = new Set(page.map((i) => i.checkin_id));
  const older = (i: FeedItem) => i.created_at < last.created_at || (i.created_at === last.created_at && i.checkin_id < last.checkin_id);
  return [...page, ...old.filter((i) => !ids.has(i.checkin_id) && older(i))];
}

/**
 * The league's wins as the gallery loads them: a page at a time, per person,
 * with thumbnail addresses. Lives above the tabs, so coming back shows
 * everything at once and downloads nothing twice.
 */
export function useWins(leagueId: string, feed: FeedItem[]) {
  const [lists, setLists] = useState<Record<string, List>>({});
  const [urls, setUrls] = useState<Kept>({});
  const latest = useRef({ lists, urls });
  useEffect(() => { latest.current = { lists, urls }; }, [lists, urls]);
  const busy = useRef(new Set<string>());

  const keep = useCallback((fresh: Record<string, string>, replace = false) => setUrls((held) => {
    const now = Date.now(), next = { ...held };
    for (const [path, url] of Object.entries(fresh)) if (replace || !held[path] || now - held[path].at > KEEP_MS) next[path] = { url, at: now };
    return next;
  }), []);

  /** The first page, or the newest again. */
  const load = useCallback(async (member: string | null) => {
    const key = member ?? EVERYONE;
    if (busy.current.has(key)) return;
    busy.current.add(key);
    if (!latest.current.lists[key] || latest.current.lists[key].state === "failed") setLists((l) => ({ ...l, [key]: { items: l[key]?.items ?? [], more: false, state: "loading" } }));
    try {
      const r = await getWins(leagueId, member);
      if (!r.ok) throw new Error(r.error);
      keep(r.data.urls);
      setLists((l) => {
        const old = l[key]?.items ?? [], items = mergeNewest(r.data.items, old, r.data.has_more);
        return { ...l, [key]: { items, more: items.length > r.data.items.length ? l[key].more : r.data.has_more, state: "ready" } };
      });
    } catch {
      // Something to look at stays; only an empty gallery shows the problem.
      setLists((l) => ({ ...l, [key]: { items: l[key]?.items ?? [], more: l[key]?.more ?? false, state: l[key]?.items.length ? "ready" : "failed" } }));
    } finally { busy.current.delete(key); }
  }, [leagueId, keep]);

  const loadMore = useCallback(async (member: string | null) => {
    const key = member ?? EVERYONE, list = latest.current.lists[key];
    const last = list?.items[list.items.length - 1];
    if (!list?.more || !last || busy.current.has(key)) return;
    busy.current.add(key);
    setLists((l) => ({ ...l, [key]: { ...l[key], state: "more" } }));
    try {
      const r = await getWins(leagueId, member, last);
      if (!r.ok) throw new Error(r.error);
      keep(r.data.urls);
      setLists((l) => {
        const have = new Set(l[key].items.map((i) => i.checkin_id));
        return { ...l, [key]: { items: [...l[key].items, ...r.data.items.filter((i) => !have.has(i.checkin_id))], more: r.data.has_more, state: "ready" } };
      });
    } catch { setLists((l) => ({ ...l, [key]: { ...l[key], state: "failed" } })); } finally { busy.current.delete(key); }
  }, [leagueId, keep]);

  // A win came or went (the league refreshes on its own): refresh the lists already open.
  const newest = feed.slice(0, 24).map((f) => f.checkin_id).join();
  const seen = useRef(newest);
  useEffect(() => {
    if (seen.current === newest) return;
    seen.current = newest;
    for (const key of Object.keys(latest.current.lists)) void load(key === EVERYONE ? null : key);
  }, [newest, load]);

  const find = useCallback((id: string) => { for (const l of Object.values(latest.current.lists)) { const i = l.items.find((x) => x.checkin_id === id); if (i) return i; } }, []);
  /** Change one win everywhere it is shown (thumbs, emoji, caption). */
  const patch = useCallback((id: string, change: Partial<FeedItem>) => setLists((l) => Object.fromEntries(
    Object.entries(l).map(([k, list]) => [k, { ...list, items: list.items.map((i) => (i.checkin_id === id ? { ...i, ...change } : i)) }]))), []);

  /** Addresses for full photos and videos, asked for only when opened. `again` replaces one that stopped working. */
  const waiting = useRef(new Set<string>());
  const need = useCallback(async (paths: string[], again = false) => {
    const now = Date.now();
    const ask = paths.filter((p) => !waiting.current.has(p) && (again || !latest.current.urls[p] || now - latest.current.urls[p].at > KEEP_MS));
    if (!ask.length) return true;
    ask.forEach((p) => waiting.current.add(p));
    try {
      const r = await getMedia(ask);
      if (r.ok) keep(r.data, true);
      return r.ok && ask.every((p) => r.data[p]);
    } catch { return false; } finally { ask.forEach((p) => waiting.current.delete(p)); }
  }, [keep]);

  // The feed is fresher than a page loaded earlier: let it win.
  const live = useMemo(() => new Map(feed.map((f) => [f.checkin_id, f])), [feed]);
  const list = useCallback((member: string | null): List | undefined => {
    const l = lists[member ?? EVERYONE];
    return l && { ...l, items: l.items.map((i) => live.get(i.checkin_id) ?? i) };
  }, [lists, live]);
  const url = useCallback((path: string | null | undefined) => (path ? urls[path]?.url : undefined), [urls]);
  return useMemo(() => ({ list, load, loadMore, find, patch, need, url }), [list, load, loadMore, find, patch, need, url]);
}
export type Wins = ReturnType<typeof useWins>;
