/** my_stats(p_league_id): the caller's all-time numbers in one league. */
export type MyStats = {
  today: string;
  /** pillar: this person's saved choice for the habit, or null for the keyword default. */
  habits: { habit_id: string; label: string; total: number; week: number; pillar: "body" | "mind" | "rest" | "craft" | "heart" | null;
    /** The league's pillar for this habit (from the task bank), before anyone's own choice. */
    default_pillar?: "body" | "mind" | "rest" | "craft" | "heart" | null; retired?: boolean }[];
  total_points: number;
  active_days: number;
  current_streak: number;
  best_streak: number;
  weeks_played: number;
  first_day: string | null;
  cheers_sent: number;
  cheers_received: number;
  shared_days: number;
  /** Rest days: whether today is one, and how many are left this week (of 2). */
  rest_today?: boolean;
  rest_left?: number;
  /** my_stats only: whether league members may view this hexagon. */
  hexagon_public?: boolean;
  /** member_stats only. */
  display_name?: string;
};

/** my_friends(): everyone who shares a league with the caller. */
export type Friend = {
  user_id: string;
  display_name: string;
  leagues: string[];
  since: string;
  last_checkin: string | null;
  checkins_7d: number;
};

/** my_activity(): the last 14 days, newest first. Thumbs carry totals, never names. */
export type ActivityItem = {
  kind: "joined" | "cheer" | "thumbs" | "emoji" | "plan" | "host";
  at: string; league_id: string; league_name: string;
  actor_id: string | null; actor_name: string | null; habit_label: string | null; checkin_id: string | null;
  up: number | null; down: number | null; emoji: string | null; unread: boolean;
};
export type Activity = { seen_at: string | null; unread: number; items: ActivityItem[] };

/** my_calendar(): one month of your days in a league. url is added by the server. */
export type CalendarMonth = {
  month: string; today: string; first_day: string | null; rest_days: string[];
  checkins: { checkin_id: string; date: string; habit_label: string; caption: string | null; counts: boolean; path: string | null; thumb: string | null; kind: "photo" | "video" | null; url?: string }[];
};

/** my_week_recap(): last Monday–Sunday. */
export type WeekRecap = {
  week_start: string; week_end: string; league_name: string; points: number; rank: number | null; members: number;
  days: { date: string; points: number }[]; active_days: number; perfect_days: number; habit_count: number;
  top: { name: string; points: number; is_me: boolean } | null;
};

export type LeagueSummary = { id: string; name: string };

export const TAB_IDS = ["friends", "league", "tasks", "stats", "profile"] as const;
export type TabId = (typeof TAB_IDS)[number];
