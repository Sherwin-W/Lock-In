"use client";

import { BusyButton } from "@/components/BusyButton";
import { useEffect, useState } from "react";
import { LP_PER_CHECKIN } from "@/features/progression/ranks";
import { getWeekRecap } from "../data";
import type { WeekRecap } from "../types";
import { AppIcon, shortDate, useDeviceState } from "../ui";

const DAY = ["M", "T", "W", "T", "F", "S", "S"];

/** ISO weekday (1 = Monday) of a YYYY-MM-DD date. */
function weekday(iso: string) { return ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1; }

/** Last week's summary, shown Monday to Wednesday until dismissed. Shareable as an image. */
export function WeekRecapCard({ leagueId, today }: { leagueId: string; today: string }) {
  const showNow = weekday(today) <= 3;
  const [dismissed, setDismissed] = useDeviceState<string[]>("hl-recap-dismissed", []);
  const [recap, setRecap] = useState<WeekRecap | null>(null);
  const [sharing, setSharing] = useState(false);
  const key = recap ? `${leagueId}:${recap.week_start}` : null;

  useEffect(() => {
    if (!showNow) return;
    let live = true;
    void getWeekRecap(leagueId).then((r) => { if (live && r.ok) setRecap(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [leagueId, showNow, today]);

  if (!showNow || !recap || !key || dismissed.includes(key) || (recap.points === 0 && !recap.top)) return null;
  const max = Math.max(1, recap.habit_count, ...recap.days.map((d) => d.points));
  const lp = recap.points * LP_PER_CHECKIN;
  const top = recap.top;
  const headline = top?.is_me ? "You topped the league!" : top ? `Top: ${top.name} with ${top.points * LP_PER_CHECKIN} LP` : "A quiet week. This one's yours.";

  async function share() {
    if (!recap) return;
    setSharing(true);
    try {
      const blob = await drawRecap(recap, headline);
      const file = new File([blob], `lock-in-week-${recap.week_start}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `My week in ${recap.league_name}` });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch { /* share sheet dismissed */ } finally { setSharing(false); }
  }

  return <section className="recap-card" aria-labelledby="recap-title">
    <div className="panel-row">
      <h2 id="recap-title" className="panel-title">Last week · {shortDate(recap.week_start)}–{shortDate(recap.week_end)}</h2>
      <button type="button" className="icon-btn small" aria-label="Hide last week's recap" onClick={() => setDismissed((d) => [...d.slice(-20), key])}><AppIcon name="close" size={16} /></button>
    </div>
    <div className="recap-main">
      <div><strong className="recap-lp">{lp}</strong><small>LP</small></div>
      {recap.rank && <div><strong className="recap-rank">#{recap.rank}</strong><small>of {recap.members}</small></div>}
      <ol className="recap-bars" aria-label="Check-ins by day">{recap.days.map((d, i) =>
        <li key={d.date} aria-label={`${shortDate(d.date)}: ${d.points}`}><span style={{ height: `${Math.max(6, (d.points / max) * 100)}%` }} className={d.points ? "on" : ""} /><small aria-hidden>{DAY[i]}</small></li>)}</ol>
    </div>
    <p className="small">{recap.active_days} active {recap.active_days === 1 ? "day" : "days"} · {recap.perfect_days} perfect · {headline}</p>
    <BusyButton busy={sharing} label="Making image…" type="button" className="pill-btn mt-2" disabled={sharing} onClick={share}><AppIcon name="share" size={16} />Share</BusyButton>
  </section>;
}

/** A 1080×1350 card in the current theme's colours. */
async function drawRecap(r: WeekRecap, headline: string): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const bg = v("--bg", "#f6f1e7"), ink = v("--ink", "#2b2620"), accent = v("--accent", "#e2725b"), muted = v("--muted-c", "#7a7062");
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = ink; g.font = "600 52px system-ui, sans-serif";
  g.fillText(r.league_name.slice(0, 28), 90, 170);
  g.fillStyle = muted; g.font = "400 40px system-ui, sans-serif";
  g.fillText(`Week of ${shortDate(r.week_start)}`, 90, 235);
  g.fillStyle = accent; g.font = "800 220px system-ui, sans-serif";
  g.fillText(String(r.points * LP_PER_CHECKIN), 80, 500);
  g.fillStyle = ink; g.font = "600 56px system-ui, sans-serif";
  g.fillText(`LP${r.rank ? `  ·  #${r.rank} of ${r.members}` : ""}`, 90, 580);
  const max = Math.max(1, r.habit_count, ...r.days.map((d) => d.points));
  r.days.forEach((d, i) => {
    const x = 90 + i * 132, h = Math.max(16, (d.points / max) * 360);
    g.fillStyle = d.points ? accent : muted; g.globalAlpha = d.points ? 1 : 0.3;
    g.beginPath(); g.roundRect(x, 1040 - h, 96, h, 20); g.fill(); g.globalAlpha = 1;
    g.fillStyle = muted; g.font = "600 36px system-ui, sans-serif"; g.fillText(DAY[i], x + 34, 1100);
  });
  g.fillStyle = ink; g.font = "500 42px system-ui, sans-serif";
  g.fillText(`${r.active_days} active days · ${r.perfect_days} perfect`, 90, 1190);
  g.fillStyle = muted; g.font = "400 38px system-ui, sans-serif";
  g.fillText(headline.slice(0, 44), 90, 1250);
  return new Promise((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error("canvas")), "image/png"));
}
