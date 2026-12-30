export type CheckinStatus = "clear" | "challenged" | "upheld" | "rejected" | "appealing";

export type DayHabit = {
  habit_id: string;
  label: string;
  completed: boolean; // a check-in exists
  checkin_id: string | null;
  status: CheckinStatus | null;
  counts: boolean; // earns its point right now
  caption?: string | null;
};

export type DayState = {
  date: string; // YYYY-MM-DD in the league's time zone
  points: number;
  habits: DayHabit[];
};

/** Shape returned by league_today(), submit_checkin() and undo_checkin(). */
export type TodayState = DayState & {
  /** Yesterday, while it is still open (until 02:00 league time); otherwise null. */
  grace: DayState | null;
};
