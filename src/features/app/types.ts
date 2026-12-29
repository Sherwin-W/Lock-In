/** my_stats(p_league_id): the caller's all-time numbers in one league. */
export type MyStats = {
  today: string;
  habits: { habit_id: string; label: string; total: number; week: number }[];
  total_points: number;
  active_days: number;
  current_streak: number;
  best_streak: number;
  weeks_played: number;
  first_day: string | null;
  cheers_sent: number;
  cheers_received: number;
  shared_days: number;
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

export type LeagueSummary = { id: string; name: string };

export const TAB_IDS = ["friends", "league", "tasks", "wins", "stats"] as const;
export type TabId = (typeof TAB_IDS)[number];
