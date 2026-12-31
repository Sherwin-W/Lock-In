"use client";

import { useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { formatWeekRange } from "@/features/leaderboard/format";
import { rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { useOpenProfile } from "../members/open-profile";
import { Sheet } from "../ui";
import { leadersAndMe } from "./leaders";

type Member = WeekState["members"][number];

export function MembersSection({ week, leaderId }: { week: WeekState; leaderId: string }) {
  const [all, setAll] = useState(false);
  const { ranked, shown, gap } = leadersAndMe(week.members);
  const row = ({ m, place }: (typeof ranked)[number]) => <MemberRow key={m.user_id} m={m} place={place} week={week} leader={m.user_id === leaderId} />;
  return <section className="panel members-panel" aria-labelledby="members-title">
    <div className="panel-row"><h2 id="members-title" className="panel-title">Members</h2><span className="tab-kicker">{formatWeekRange(week.week_start, week.week_end)}</span></div>
    <ol className="member-list">{shown.flatMap((r, i) => gap && i === shown.length - 1 ? [<li key="gap" className="member-gap" aria-hidden>⋯</li>, row(r)] : [row(r)])}</ol>
    {shown.length < ranked.length && <button type="button" className="text-btn members-all" onClick={() => setAll(true)}>View all {ranked.length} members</button>}
    <Sheet open={all} onClose={() => setAll(false)} title={`${ranked.length} members`} tall>
      <ol className="member-list">{ranked.map(row)}</ol>
    </Sheet>
  </section>;
}

function MemberRow({ m, place, week, leader }: { m: Member; place: number; week: WeekState; leader: boolean }) {
  const open = useOpenProfile();
  const r = rankProgress(m.points, week.habit_count);
  return <li className={`member ${m.is_me ? "me" : ""}`} aria-current={m.is_me || undefined}>
    <span className="member-pos" aria-hidden>{place}</span>
    <AvatarButton name={m.display_name} seed={m.user_id} size={40} />
    <button type="button" className="member-main" onClick={() => open?.(m.user_id, m.display_name)}
      aria-label={`${place}. ${m.display_name}${m.is_me ? " (you)" : ""}, ${r.lp} LP, ${m.today_points} of ${week.habit_count} today, ${r.rank.name}`}>
      <span className="min-w-0 flex-1 text-left"><strong className="truncate block">{m.display_name}{m.is_me && <span className="you"> you</span>}</strong>
        <small className="truncate block">{leader ? "Leader · " : ""}{m.today_points}/{week.habit_count} today</small></span>
      <span className="member-lp"><b>{r.lp}</b><small>LP</small></span>
      <RankCrest level={r.index} size={30} />
    </button>
  </li>;
}
