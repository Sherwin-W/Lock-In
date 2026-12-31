"use client";

import Link from "next/link";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import type { Activity, ActivityItem } from "../types";
import { AppIcon, Sheet, useNow } from "../ui";

/** Bell with an unread count, for tab headers. */
export function InboxButton({ unread, onOpen }: { unread: number; onOpen: () => void }) {
  return <button type="button" className="icon-btn bell" onClick={onOpen}
    aria-label={unread ? `Activity, ${unread} new` : "Activity"}>
    <AppIcon name="bell" size={21} />
    {unread > 0 && <span className="bell-badge" aria-hidden>{unread > 9 ? "9+" : unread}</span>}
  </button>;
}

function ago(iso: string, now: number | null) {
  if (now === null) return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

function describe(i: ActivityItem, multi: boolean): string {
  const where = multi ? ` in ${i.league_name}` : "";
  switch (i.kind) {
    case "joined": return `${i.actor_name} joined ${i.league_name}`;
    case "cheer": return `${i.actor_name} high-fived you${where}`;
    case "thumbs": return `Your ${i.habit_label} photo got 👍 ${i.up}${i.down ? ` 👎 ${i.down}` : ""}`;
    case "emoji": return `${i.actor_name} reacted ${i.emoji} to your ${i.habit_label} photo`;
    case "plan": return `${i.actor_name} planned ${i.habit_label} together${where}`;
    case "host": return `You're now the host of ${i.league_name}`;
  }
}

/** The last 14 days of things that happened to you, across your leagues. */
export function InboxSheet({ open, activity, onClose, leagueId, onGo }: {
  open: boolean; activity: Activity | null; onClose: () => void;
  /** The league on screen; items about it switch tab instead of loading a page. */
  leagueId: string; onGo: (tab: "tasks" | "league", view?: "wins") => void;
}) {
  const now = useNow();
  const items = activity?.items ?? [];
  const multi = new Set(items.map((i) => i.league_id)).size > 1;
  return <Sheet open={open} onClose={onClose} title="Activity" tall>
    {activity === null
      ? <ul className="inbox" aria-busy="true" aria-label="Loading activity">{[0, 1, 2, 3].map((k) => <li key={k} className="inbox-item">
        <span className="skeleton round" style={{ width: 36, height: 36 }} /><span className="flex-1"><span className="skeleton line" /><span className="skeleton line short" /></span></li>)}</ul>
      : items.length === 0
        ? <div className="empty"><AppIcon name="bell" size={28} /><p>Nothing new yet. High-fives, reactions and new members show up here.</p></div>
        : <ul className="inbox">{items.map((i, k) => {
          const photo = i.kind === "thumbs" || i.kind === "emoji";
          return <li key={`${i.kind}-${i.at}-${k}`} className={`inbox-item ${i.unread ? "unread" : ""}`}>
            {i.actor_id && i.actor_name ? <AvatarButton name={i.actor_name} seed={i.actor_id} size={36} />
              : <span className="inbox-icon"><AppIcon name={i.kind === "host" ? "crown" : "thumbUp"} size={18} /></span>}
            <Link className="inbox-main"
              onClick={(e) => {
                if (i.league_id !== leagueId || e.metaKey || e.ctrlKey) { onClose(); return; }
                e.preventDefault(); // already in this league: just switch tab
                if (i.kind === "plan") onGo("tasks"); else onGo("league", photo ? "wins" : undefined);
              }}
              href={`/league/${i.league_id}?tab=${photo ? "wins" : i.kind === "plan" ? "tasks" : "league"}`}>
              <span className="min-w-0 flex-1"><span className="block">{describe(i, multi)}</span>
                <small className="muted-2" suppressHydrationWarning>{ago(i.at, now)}{i.unread ? " · new" : ""}</small></span>
              {i.unread && <span className="unread-dot" aria-hidden />}
            </Link>
          </li>;
        })}</ul>}
    <p className="small muted-2 mt-3">Thumbs show totals only. Nobody sees who voted.</p>
  </Sheet>;
}
