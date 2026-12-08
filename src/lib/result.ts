export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  not_authenticated: "Please sign in again.",
  not_a_member: "You're not a member of this league.",
  not_league_owner: "Only the league creator can do that.",
  invalid_invite: "This invite link is invalid or has been revoked.",
  invalid_name: "League names need 1–60 characters.",
  invalid_time_zone: "Pick a valid time zone.",
  invalid_habit_count: "Choose between 1 and 5 habits.",
  invalid_habit_label: "Habit names can be at most 40 characters.",
  duplicate_habit: "Each habit must be different.",
  invalid_habit: "That habit isn't part of this league.",
};

/** Map a Postgres error message (our stable codes) to user-facing text. */
export function friendlyError(message: string | undefined): string {
  if (message && MESSAGES[message]) return MESSAGES[message];
  return "Something went wrong. Please try again.";
}
