"use client";

import { useEffect, useMemo, useState } from "react";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { getMemberStats } from "../data";
import { AppIcon, Sheet } from "../ui";
import type { MyStats } from "../types";
import { Hexagon } from "./Hexagon";
import { PillarInfoSheet } from "./PillarInfo";
import { pillarStates } from "./pillars";

type MemberStats = { id: string; stats?: MyStats; error?: string };
/** Another member's numbers; null while loading, or when nobody is asked about. */
export function useMemberStats(leagueId: string, userId: string | null): MemberStats | null {
  const [state, setState] = useState<MemberStats | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    getMemberStats(leagueId, userId)
      .then((r) => { if (live) setState(r.ok ? { id: userId, stats: r.data } : { id: userId, error: r.error }); })
      .catch(() => { if (live) setState({ id: userId, error: "Couldn't load right now." }); });
    // Forget it on closing: they may make it private before it is opened again.
    return () => { live = false; setState(null); };
  }, [leagueId, userId]);
  return state && state.id === userId ? state : null;
}

/** Someone else's hexagon (read-only), unless they keep it private. */
export function MemberHexagonSheet({ leagueId, member, onClose }: {
  leagueId: string; member: { user_id: string; display_name: string } | null; onClose: () => void;
}) {
  const [info, setInfo] = useState<number | null>(null);
  const current = useMemberStats(leagueId, member?.user_id ?? null);
  const states = useMemo(() => (current?.stats ? pillarStates(current.stats) : null), [current]);
  if (!member) return null;
  const name = member.display_name;
  return <>
    <Sheet open onClose={onClose} title={`${name}'s hexagon`} tall>
      <div className="flex justify-center mb-2"><AvatarButton name={name} seed={member.user_id} size={64} profile={false} /></div>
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
