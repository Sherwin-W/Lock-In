import type { CheckinStatus } from "@/features/checkin/types";

/** One voting round as returned by league_feed(). Tallies are null while open. */
export type FeedRound = {
  challenge_id: string;
  round: 1 | 2;
  opened_by: string;
  closes_at: string;
  open: boolean;
  result: "rejected" | "upheld" | "stands" | null;
  legit: number | null;
  not_legit: number | null;
  eligible: number;
  my_vote: boolean | null;
  can_vote: boolean;
};

export type FeedProof = { path: string; round: 1 | 2; taken_at: string; note: string | null };

/** Shape of each item returned by league_feed() (last 7 league days, newest first). */
export type FeedItem = {
  checkin_id: string;
  user_id: string;
  display_name: string;
  is_me: boolean;
  habit_label: string;
  checkin_date: string;
  created_at: string;
  status: CheckinStatus;
  counts: boolean;
  can_challenge: boolean;
  challenge_until: string;
  can_appeal: boolean;
  appeal_until: string | null;
  proofs: FeedProof[];
  rounds: FeedRound[];
};
