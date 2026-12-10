/** Shape returned by league_standings(). */
export type StandingsState = {
  week_start: string; // Monday, YYYY-MM-DD
  week_end: string; // Sunday
  rows: StandingRow[];
};

export type StandingRow = {
  user_id: string;
  display_name: string;
  points: number;
  rank: number; // ties share a rank (1,1,3)
  trust: number; // all-time: votes that matched a final, decisive challenge outcome
  is_me: boolean;
};
