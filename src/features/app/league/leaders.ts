import type { WeekState } from "@/features/progression/types";

type Member = WeekState["members"][number];
/** Everyone fits up to here; bigger leagues show the leaders and you. */
const ALL_FIT = 6, LEADERS = 5;

/** This week's order. Same points: the order the server gave, so nobody jumps around. */
export function leadersAndMe(members: Member[]) {
  const ranked = [...members].sort((a, b) => b.points - a.points).map((m, i) => ({ m, place: i + 1 }));
  if (ranked.length <= ALL_FIT) return { ranked, shown: ranked, gap: false };
  const top = ranked.slice(0, LEADERS), me = ranked.find((r) => r.m.is_me);
  return me && me.place > LEADERS ? { ranked, shown: [...top, me], gap: me.place > LEADERS + 1 } : { ranked, shown: top, gap: false };
}
