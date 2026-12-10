import { Icon } from "@/components/Icon";
import type { WeekState } from "./types";
import type { TodayState } from "@/features/checkin/types";
import { PlanCard, type SocialAction } from "./PlanCard";
import { sendCheer } from "./social-actions";

export function TogetherQuest({ week, canInvite, leagueId, today, timeZone, pending, onAction, message }: {
  week: WeekState; canInvite: boolean; leagueId: string; today: TodayState; timeZone: string;
  pending: boolean; onAction: SocialAction; message: { error?: string; success?: string };
}) {
  const social = week.social ?? { sent: [], received: [], plan: null };
  const sharedDays = week.days.filter((day) => day.participants >= 2).length;
  const complete = sharedDays >= 3;
  const togetherToday = week.members.filter((member) => member.today_points > 0).length >= 2;
  return <section className="card duo-card" aria-labelledby="duo-heading">
    <div className="section-heading"><p className="eyebrow">{week.members.length > 2 ? "Crew quest" : "Duo quest"}</p><span className="pill" style={{ background: "#e9e6d4", color: "#625f40" }}><Icon name={complete ? "check" : "people"} size={13} />{complete ? "Quest complete" : "This week"}</span></div>
    <h2 id="duo-heading">Three days. Side by side.</h2>
    <p className="small muted mt-3">On 3 days this week, you and a friend each check off at least one habit. Same day, your own pace.</p>
    <div className="progress-track" role="progressbar" aria-label="Shared days quest" aria-valuemin={0} aria-valuemax={3} aria-valuenow={Math.min(3, sharedDays)}><div className="progress-fill" style={{ width: `${Math.min(100, sharedDays / 3 * 100)}%` }} /></div>
    <div className="flex items-center justify-between gap-2 text-xs"><strong>{Math.min(sharedDays, 3)} / 3 shared days</strong><span className="muted">{complete ? "You made this week a team effort." : "Room for rest days, too."}</span></div>
    <div className="mt-4">{week.members.map((member) => <div className="friend-row" key={member.user_id}>
      <span className="friend-avatar">{member.display_name.slice(0, 1).toUpperCase()}</span>
      <span className="friend-name">{member.display_name}{member.is_me && <span className="muted font-normal"> · you</span>}</span>
      <span className={`friend-status ${member.today_points ? "done" : ""}`}>{member.today_points ? "✓ Here today" : "Not yet today"}</span>
      {!member.is_me && <button className={`cheer-button ${social.sent.includes(member.user_id) ? "sent" : ""}`} aria-label={social.sent.includes(member.user_id) ? `High-five sent to ${member.display_name}` : `High-five ${member.display_name}`} disabled={pending || social.sent.includes(member.user_id)} onClick={() => onAction("cheer", () => sendCheer(leagueId, member.user_id))}>{social.sent.includes(member.user_id) ? "✓" : "✦"}</button>}
    </div>)}</div>
    {week.members.length < 2 && <div className="mt-4 rounded-xl border border-dashed border-[#ccc7ab] p-4"><p className="small muted">Your wins count already. Add your person to start collecting shared days.</p>{canInvite && <a href="#invite-friends" className="text-button inline-flex items-center gap-2 mt-1">Invite your friend <Icon name="arrow" size={14} /></a>}</div>}
    {social.received.length > 0 && <p className="cheer-received" role="status">✦ {social.received.join(" & ")} sent you a high-five. They&apos;re rooting for you.</p>}
    {message.error && <p className="form-error mt-3" role="alert">{message.error}</p>}
    {message.success && <p className="small mt-3 text-[#55764a]" role="status">{message.success}</p>}
    {togetherToday && <p className="small mt-4 text-[#55764a]">✦ You both showed up today. That&apos;s a shared win.</p>}
    <PlanCard leagueId={leagueId} today={today} timeZone={timeZone} social={social} pending={pending} onAction={onAction} />
  </section>;
}
