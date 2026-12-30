"use client";

import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/features/avatar/Avatar";
import { getMemberStats } from "../actions";
import { AppIcon, Sheet } from "../ui";
import type { MyStats } from "../types";
import { Hexagon } from "./Hexagon";
import { PillarInfoSheet } from "./PillarInfo";
import { pillarStates } from "./pillars";

/** Someone else's hexagon (read-only), unless they keep it private. */
export function MemberHexagonSheet({ leagueId, member, onClose }: {
  leagueId: string; member: { user_id: string; display_name: string } | null; onClose: () => void;
}) {
  const [state, setState] = useState<{ id: string; stats?: MyStats; error?: string } | null>(null);
  const [info, setInfo] = useState<number | null>(null);
  useEffect(() => {
    if (!member) return;
    let live = true;
    getMemberStats(leagueId, member.user_id)
      .then((r) => { if (live) setState(r.ok ? { id: member.user_id, stats: r.data } : { id: member.user_id, error: r.error }); })
      .catch(() => { if (live) setState({ id: member.user_id, error: "Couldn't load right now." }); });
    return () => { live = false; };
  }, [leagueId, member]);
  const current = state && member && state.id === member.user_id ? state : null;
  const states = useMemo(() => (current?.stats ? pillarStates(current.stats) : null), [current]);
  if (!member) return null;
  const name = member.display_name;
  return <>
    <Sheet open onClose={onClose} title={`${name}'s hexagon`} tall>
      <div className="flex justify-center mb-2"><Avatar name={name} seed={member.user_id} size={64} /></div>
      {!current && <div role="status" aria-busy="true" className="grid justify-items-center gap-3 py-4">
        <span className="sr-only">Loading their hexagon…</span>
        <div className="skeleton" aria-hidden style={{ width: 220, height: 220, clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)" }} />
        <div className="skeleton line" aria-hidden style={{ width: 160 }} />
      </div>}
      {current?.error === "stats_private" && <div className="empty"><AppIcon name="lock" size={28} /><p>{name} keeps their hexagon private.</p></div>}
      {current?.error && current.error !== "stats_private" && <p role="alert" className="form-error">{current.error}</p>}
      {states && current?.stats && <>
        <Hexagon states={states} onInfo={setInfo} label={`${name}'s pillars`} />
        <ul className="peek-list">{states.map((s, i) => <li key={s.pillar.id}>
          <button type="button" onClick={() => setInfo(i)}>
            <span className="legend-dot" style={{ background: s.pillar.color }} />
            <span className="min-w-0 flex-1 text-left"><strong>{s.pillar.name}</strong> · {s.pillar.stages[s.stage]}</span>
            <span className="muted-2">{s.points} pts</span>
          </button>
        </li>)}</ul>
        <p className="tiny muted-2 mt-2">{current.stats.active_days} active days · best streak {current.stats.best_streak}d</p>
      </>}
    </Sheet>
    {states && current?.stats && <PillarInfoSheet state={info === null ? null : states[info]} habits={current.stats.habits}
      whose={`${name}'s`} onClose={() => setInfo(null)} />}
  </>;
}
