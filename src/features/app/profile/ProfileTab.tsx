"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LinkBusy } from "@/components/LinkBusy";
import { RankCrest } from "@/components/RankCrest";
import { signOut } from "@/features/auth/actions";
import { ProfilePhoto } from "@/features/avatar/ProfilePhoto";
import type { AvatarRef } from "@/features/avatar/store";
import { DisplayNameForm } from "@/features/league/DisplayNameForm";
import { rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { setHexagonPublic } from "../actions";
import { THEMES, THEME_KEY, type ThemeId } from "../theme";
import { AppIcon, Sheet, useDeviceState, type IconName } from "../ui";
import type { LeagueSummary } from "../types";
import { RemindersSettings } from "./Reminders";

type SheetId = "name" | "theme" | "leagues" | "signout" | "reminders";

export function ProfileTab({ me, week, leagues, currentLeague, hexagonPublic, onHexagonPublic, onPicture, onError }: {
  me: { id: string; name: string }; week: WeekState; leagues: LeagueSummary[]; currentLeague: string;
  hexagonPublic: boolean; onHexagonPublic: (v: boolean) => void; onPicture: (picture: AvatarRef | null) => void; onError: (msg: string) => void;
}) {
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [saving, setSaving] = useState(false);
  const [theme] = useDeviceState<ThemeId>(THEME_KEY, "cream");
  const [reminders, setReminders] = useDeviceState<string>("hl-reminders", "Off");
  const rank = rankProgress(week.members.find((m) => m.is_me)?.points ?? 0, week.habit_count);

  async function togglePrivacy() {
    const next = !hexagonPublic;
    setSaving(true); onHexagonPublic(next);
    try {
      const res = await setHexagonPublic(next);
      if (!res.ok) { onHexagonPublic(!next); onError(res.error); }
    } catch { onHexagonPublic(!next); onError("Couldn't save right now."); }
    finally { setSaving(false); }
  }

  const row = (icon: IconName, label: string, value: string, open: SheetId) =>
    <button type="button" className="setting-row" onClick={() => setSheet(open)}>
      <span className="setting-icon"><AppIcon name={icon} size={18} /></span>
      <span className="min-w-0 flex-1 text-left">{label}</span>
      <span className="setting-value">{value}</span><AppIcon name="chevron" size={16} />
    </button>;

  return <div className="tab-page">
    <header className="me-card">
      <ProfilePhoto me={me} onChange={onPicture} />
      <h1 className="tab-title">{me.name}</h1>
      <p className="tab-sub"><RankCrest level={rank.index} size={22} /> {rank.rank.name} · {rank.lp} LP this week · {leagues.length} {leagues.length === 1 ? "league" : "leagues"}</p>
    </header>

    <section className="settings" aria-labelledby="s-profile"><h2 id="s-profile" className="list-title">Profile</h2>
      {row("users", "Display name", me.name, "name")}
      {row("league", "Your leagues", String(leagues.length), "leagues")}
    </section>

    <section className="settings" aria-labelledby="s-notify"><h2 id="s-notify" className="list-title">Notifications</h2>
      {row("bell", "Reminders", reminders, "reminders")}
    </section>

    <section className="settings" aria-labelledby="s-privacy"><h2 id="s-privacy" className="list-title">Privacy</h2>
      <div className="setting-row">
        <span className="setting-icon"><AppIcon name="stats" size={18} /></span>
        <label htmlFor="hex-public" className="min-w-0 flex-1">Show my hexagon to league members
          <small className="block muted-2">{hexagonPublic ? "Friends in your leagues can open your hexagon." : "Only you can see your hexagon."}</small></label>
        <button id="hex-public" type="button" role="switch" aria-checked={hexagonPublic} disabled={saving}
          className="switch" onClick={togglePrivacy}><span /></button>
      </div>
    </section>

    <section className="settings" aria-labelledby="s-look"><h2 id="s-look" className="list-title">Appearance</h2>
      {row("sparkle", "Theme", THEMES.find((t) => t.id === theme)?.name ?? "Cream", "theme")}
    </section>

    <section className="settings" aria-labelledby="s-account"><h2 id="s-account" className="list-title">Account</h2>
      <button type="button" className="setting-row quiet" onClick={() => setSheet("signout")}>
        <span className="setting-icon"><AppIcon name="back" size={18} /></span>
        <span className="min-w-0 flex-1 text-left">Sign out</span>
      </button>
    </section>

    <Sheet open={sheet === "name"} onClose={() => setSheet(null)} title="How friends see you"><DisplayNameForm current={me.name} /></Sheet>
    <Sheet open={sheet === "reminders"} onClose={() => setSheet(null)} title="Reminders"><RemindersSettings onSaved={setReminders} /></Sheet>
    <Sheet open={sheet === "theme"} onClose={() => setSheet(null)} title="Appearance"><ThemePicker /></Sheet>
    <Sheet open={sheet === "leagues"} onClose={() => setSheet(null)} title="Your leagues">
      <ul className="person-list">{leagues.map((l) => <li key={l.id}>
        <Link href={`/league/${l.id}?tab=league`} className="league-pick"><LinkBusy />
          <span className="group-badge small"><AppIcon name="league" size={18} /></span>
          <span className="min-w-0 flex-1 truncate">{l.name}</span>
          {l.id === currentLeague ? <span className="count-pill">Here</span> : <AppIcon name="chevron" size={16} />}
        </Link></li>)}</ul>
      <Link href="/#create-league" className="btn-ghost mt-4"><AppIcon name="plus" size={16} />Start a new league</Link>
    </Sheet>
    <Sheet open={sheet === "signout"} onClose={() => setSheet(null)} title="Sign out?">
      <p className="small muted-2 mb-4">You&apos;ll stay signed in on your other devices.</p>
      <form action={signOut}><button type="submit" className="btn-ghost danger">Sign out</button></form>
    </Sheet>
  </div>;
}

export function ThemePicker() {
  const [theme, setTheme] = useDeviceState<ThemeId>(THEME_KEY, "cream");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <div className="theme-list" role="radiogroup" aria-label="Colour theme">
    {THEMES.map((t) => <button key={t.id} type="button" role="radio" aria-checked={theme === t.id}
      className={`theme-option ${theme === t.id ? "on" : ""}`} onClick={() => setTheme(t.id)}>
      <span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c }} />)}</span>
      <span className="min-w-0 flex-1 text-left"><strong>{t.name}</strong><small>{t.note}</small></span>
      {theme === t.id && <AppIcon name="check" size={18} />}
    </button>)}
  </div>;
}
