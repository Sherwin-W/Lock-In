export type Message = {
  id: string; sender_id: string; sender_name: string; body: string | null; created_at: string;
  deleted: boolean; mine: boolean;
  /** From someone you blocked: shown collapsed. */
  hidden: boolean;
  /** Client-only: still sending. */
  pending?: boolean;
};

export type MessagePage = { messages: Message[]; has_more: boolean };

/** my_chats(): every league's group chat, plus your direct messages. */
export type ChatSummary = {
  kind: "league" | "dm"; conversation_id: string | null; league_id: string | null; title: string;
  other_id: string | null; can_send: boolean; blocked: boolean; shares_league: boolean; last: Message | null; unread: number;
};

/** What the app asks to open: a league's group chat or a DM with someone. */
export type ChatTarget = { kind: "league"; leagueId: string } | { kind: "dm"; userId: string } | { kind: "conversation"; id: string };
