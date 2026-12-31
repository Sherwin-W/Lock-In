"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/features/avatar/Avatar";
import { friendlyError, type ActionResult } from "@/lib/result";
import { prepareProof, ProofError, proofFormData } from "@/features/checkin/photo";
import { usePhotoPicker } from "@/features/checkin/usePhotoPicker";
import { appealCheckin, castVote, challengeCheckin } from "./actions";
import type { FeedItem, FeedRound } from "./types";

type ReviewAction = (work: () => Promise<ActionResult>) => Promise<ActionResult>;

const BADGE: Record<string, { text: string; cls: string } | undefined> = {
  challenged: { text: "Under review", cls: "badge-amber" },
  appealing: { text: "Appeal under review", cls: "badge-amber" },
  upheld: { text: "Upheld", cls: "badge-lime" },
  rejected: { text: "Rejected", cls: "badge-red" },
};

const RESULT_TEXT = { rejected: "Rejected", upheld: "Upheld", stands: "Stands (no majority)" } as const;

/** Client clock, set after mount so server and client markup match. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function timeLeft(iso: string, now: number | null) {
  if (now === null) return "";
  const mins = Math.max(0, Math.round((Date.parse(iso) - now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

export function ProofFeed({
  leagueId,
  items,
  urls,
  onAction,
  pending,
}: {
  leagueId: string;
  items: FeedItem[];
  urls: Record<string, string>;
  onAction: ReviewAction;
  pending: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, 3);
  return (
    <section aria-labelledby="proof-heading" className="card proof-feed">
      <h2 id="proof-heading" className="text-lg font-bold">
        Little wins, in pictures
      </h2>
      <p className="text-xs muted">
        Your league’s last 7 days. Celebrate the effort. If a photo doesn’t match the task, you can ask for a review within 48 hours.
      </p>
      {items.length === 0 ? (
        <p className="mt-4 text-sm muted">Your first photo starts the story. Add one from your checklist.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {visible.map((item) => (
            <ProofCard key={item.checkin_id} leagueId={leagueId} item={item} urls={urls} onAction={onAction} pending={pending} />
          ))}
        </ul>
      )}
      {items.length > 3 && <button className="text-button mt-4" onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer photos" : `See all ${items.length} wins`}</button>}
    </section>
  );
}

function ProofCard({ leagueId, item, urls, onAction, pending }: { leagueId: string; item: FeedItem; urls: Record<string, string>; onAction: ReviewAction; pending: boolean }) {
  const router = useRouter();
  const now = useNow();
  const picker = usePhotoPicker();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appealing, setAppealing] = useState(false);
  const [note, setNote] = useState("");
  const badge = BADGE[item.status];

  async function run(label: string, fn: () => Promise<ActionResult>) {
    setBusy(label);
    setError(null);
    try {
      const res = await onAction(fn);
      if (!res.ok) setError(res.error ?? friendlyError(undefined));
      else router.refresh();
    } catch (e) {
      setError(friendlyError(e instanceof ProofError ? e.message : undefined));
    } finally {
      setBusy(null);
    }
  }

  function challenge() {
    if (!confirm(`Challenge ${item.display_name}'s "${item.habit_label}"? This counts as your "not legit" vote.`)) return;
    run("challenge", () => challengeCheckin(leagueId, item.checkin_id));
  }

  function appeal() {
    picker.pick((file) =>
      run("appeal", async () => {
        const proof = await prepareProof(file);
        const res = await appealCheckin(
          proofFormData(proof, { league_id: leagueId, checkin_id: item.checkin_id, note }),
        );
        if (res.ok) setAppealing(false);
        return res;
      }),
    );
  }

  return (
    <li aria-label={`${item.is_me ? "You" : item.display_name} · ${item.habit_label}`} className="rounded-xl border border-stone-200 bg-white p-3">
      {picker.input}
      <div className="flex items-start justify-between gap-2">
        <Avatar name={item.display_name} seed={item.user_id} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {item.is_me ? "You" : item.display_name} · {item.habit_label}
          </p>
          <p className="text-xs muted">{item.checkin_date}</p>
        </div>
        {badge && <span className={`badge ${badge.cls}`}>{badge.text}</span>}
      </div>

      {item.proofs.length === 0 && <p className="small muted mt-3">Saved before photo check-ins were introduced.</p>}
      <div className="mt-3 space-y-2">
        {item.proofs.map((p) => (
          <figure key={p.path}>
            {p.round === 2 && <figcaption className="mb-1 text-xs font-semibold text-ink">Appeal proof</figcaption>}
            {urls[p.path] && p.kind === "video" ? (
              <video src={urls[p.path]} controls muted playsInline preload="none" poster={p.thumb ? urls[p.thumb] : undefined}
                aria-label={`${item.display_name}'s proof for ${item.habit_label}`} className="max-h-96 w-full rounded-lg bg-stone-100" />
            ) : urls[p.path] ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
              <img
                src={urls[p.path]}
                alt={`${item.display_name}'s proof for ${item.habit_label}`}
                loading="lazy"
                className="max-h-96 w-full rounded-lg bg-stone-100 object-contain"
              />
            ) : (
              <div className="rounded-lg bg-stone-100 p-6 text-center text-xs muted">Photo unavailable</div>
            )}
            {p.note && <p className="mt-1 text-sm text-ink">“{p.note}”</p>}
          </figure>
        ))}
      </div>

      {item.rounds.map((r) => (
        <RoundBox
          key={r.challenge_id}
          round={r}
          isOwner={item.is_me}
          now={now}
          busy={busy}
          pending={pending}
          onVote={(legit) => run(`vote-${r.challenge_id}`, () => castVote(leagueId, r.challenge_id, legit))}
        />
      ))}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {item.can_challenge && (
          <button type="button" onClick={challenge} disabled={!!busy || pending} className="btn-small btn-danger">
            {busy === "challenge" ? "Challenging…" : "Challenge"}
          </button>
        )}
        {item.can_appeal && !appealing && (
          <>
            <button type="button" onClick={() => setAppealing(true)} disabled={pending} className="btn-small btn-primary">
              Appeal with more proof
            </button>
            {item.appeal_until && (
              <span className="text-xs muted" suppressHydrationWarning>
                {timeLeft(item.appeal_until, now)} left to appeal
              </span>
            )}
          </>
        )}
      </div>

      {appealing && (
        <div className="mt-3 space-y-2 rounded-lg border border-stone-200 p-3">
          <label className="block">
            <span className="label">Note for your league (optional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={280}
              rows={2}
              className="field"
              placeholder="e.g. here's my watch workout summary from the same session"
            />
          </label>
          <p className="text-xs muted">Pick another photo taken on {item.checkin_date}. Everyone votes again.</p>
          <div className="flex gap-2">
            <button type="button" onClick={appeal} disabled={!!busy || pending} className="btn-small btn-primary">
              {busy === "appeal" ? "Uploading…" : "Choose photo & submit"}
            </button>
            <button type="button" onClick={() => setAppealing(false)} disabled={!!busy || pending} className="btn-small">
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm form-error">
          {error}
        </p>
      )}
    </li>
  );
}

function RoundBox({
  round,
  isOwner,
  now,
  busy,
  onVote,
  pending,
}: {
  round: FeedRound;
  isOwner: boolean;
  now: number | null;
  busy: string | null;
  onVote: (legit: boolean) => void;
  pending: boolean;
}) {
  const title = round.round === 1 ? `Challenged by ${round.opened_by}` : "Appeal vote";
  const voting = busy === `vote-${round.challenge_id}`;

  if (!round.open) {
    return (
      <div className="mt-3 rounded-lg bg-stone-100 p-3 text-sm">
        <p className="font-semibold">
          {title}: {round.result ? RESULT_TEXT[round.result] : ""}
        </p>
        <p className="text-xs muted">
          {round.not_legit} not legit · {round.legit} legit
          {round.my_vote !== null && ` · you voted ${round.my_vote ? "legit" : "not legit"}`}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm ring-1 ring-amber-300/30">
      <p className="font-semibold">{title}</p>
      <p className="text-xs muted" suppressHydrationWarning>
        Votes stay hidden until voting closes{now !== null && ` · closes in ${timeLeft(round.closes_at, now)}`}
      </p>
      {round.can_vote ? (
        <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Your vote">
          <button
            type="button"
            aria-pressed={round.my_vote === true}
            disabled={voting || pending}
            onClick={() => onVote(true)}
            className={`btn-small ${round.my_vote === true ? "btn-primary" : ""}`}
          >
            Legit
          </button>
          <button
            type="button"
            aria-pressed={round.my_vote === false}
            disabled={voting || pending}
            onClick={() => onVote(false)}
            className={`btn-small ${round.my_vote === false ? "btn-danger" : ""}`}
          >
            Not legit
          </button>
        </div>
      ) : (
        <p className="mt-1 text-xs muted">
          {isOwner ? "Your league is voting on this." : "You joined after this vote started."}
        </p>
      )}
    </div>
  );
}
