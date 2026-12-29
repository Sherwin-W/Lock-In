import type { WeekState } from "@/features/progression/types";

export type WeeklyQuest = {
  id: string;
  title: string;
  detail: string;
  current: number;
  goal: number;
  reward: string;
  done: boolean;
};

/** Weekly tasks are derived from the week's real check-ins; no extra storage. */
export function weeklyQuests(week: WeekState): WeeklyQuest[] {
  const me = week.members.find((m) => m.is_me);
  const habits = Math.max(1, week.habit_count);
  const active = me?.active_days ?? 0;
  const points = me?.points ?? 0;
  const perfect = week.days.filter((d) => d.points >= habits).length;
  const shared = week.days.filter((d) => d.participants >= 2).length;
  const quests: Omit<WeeklyQuest, "done">[] = [
    { id: "show-up", title: "Show up 5 days", detail: "Any check-in counts for the day. Rest days are fine.", current: active, goal: 5, reward: "+ Grit" },
    { id: "perfect", title: "One perfect day", detail: `Finish all ${habits} habit${habits === 1 ? "" : "s"} on the same day.`, current: perfect, goal: 1, reward: "Bonus crest glow" },
    { id: "duo", title: "3 days side by side", detail: "Days when you and at least one friend both check in.", current: shared, goal: 3, reward: "+ Heart" },
    { id: "volume", title: `${habits * 4} check-ins`, detail: "Total check-ins this week across all habits.", current: points, goal: habits * 4, reward: "Stargazer pace" },
  ];
  return quests.map((q) => ({ ...q, current: Math.min(q.current, q.goal), done: q.current >= q.goal }));
}
