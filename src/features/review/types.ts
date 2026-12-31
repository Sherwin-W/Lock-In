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

export type FeedProof = {
  path: string; round: 1 | 2; taken_at: string; note: string | null;
  kind: "photo" | "video";
  /** Small square picture (a video's poster). Null for check-ins from before thumbnails. */
  thumb: string | null; duration_ms: number | null; width: number | null; height: number | null;
};

/** Shape of each item returned by league_feed() (last 7 league days, newest first). */
/** Thumbs from league members: a signal only, it doesn't change points. mine: 1, -1 or null. */
export type Reactions = { up: number; down: number; mine: 1 | -1 | null };

/** Emoji reactions with names (unlike thumbs). */
export const EMOJIS = ["🔥", "💪", "👏", "😂", "😮", "❤️"] as const;
export type EmojiReaction = { emoji: string; count: number; mine: boolean; names: string[] };

export type FeedItem = {
  reactions: Reactions;
  emojis?: EmojiReaction[];
  caption?: string | null;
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
