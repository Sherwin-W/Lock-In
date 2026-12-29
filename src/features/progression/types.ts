import type { StandingRow } from "@/features/leaderboard/types";

export type WeekState = {
  social?: SocialState;
  today: string;
  week_start: string;
  week_end: string;
  resets_at: string;
  habit_count: number;
  best_points: number;
  members: (StandingRow & { today_points: number; active_days: number })[];
  days: { date: string; points: number; participants: number }[];
  history: { week_start: string; week_end: string; points: number; active_days: number; shared_days: number }[];
};

export type SocialState = {
  sent: string[];
  received: string[];
  plan: null | {
    id: string;
    label: string;
    starts_at: string;
    is_creator: boolean;
    participants: { user_id: string; display_name: string; is_me: boolean }[];
  };
};
