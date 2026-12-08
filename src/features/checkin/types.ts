/** Shape returned by league_today() and set_checkin(). */
export type TodayState = {
  date: string; // YYYY-MM-DD in the league's time zone
  points: number;
  habits: { habit_id: string; label: string; completed: boolean }[];
};
