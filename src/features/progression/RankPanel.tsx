import { RankCrest } from "@/components/RankCrest";
import { RANKS, rankProgress } from "./ranks";

export function RankPanel({ points, habitCount }: { points: number; habitCount: number }) {
  const progress = rankProgress(points, habitCount);
  return <section className="card rank-panel" aria-label="Your weekly rank">
    <div className="rank-top">
      <div>
        <p className="eyebrow">Your weekly crest</p>
        <h2>{progress.rank.name}</h2>
        <p className="rank-points"><span key={progress.lp} className="lp-number">{progress.lp}</span> <small>League Points</small></p>
      </div>
      <RankCrest level={progress.index} size={128} />
    </div>
    <div className="rank-progress">
      <div className="progress-track" role="progressbar" aria-label="Progress to next crest" aria-valuemin={progress.floor} aria-valuemax={progress.ceiling} aria-valuenow={Math.min(progress.lp, progress.ceiling)}>
        <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="rank-progress-label"><span>{progress.next ? `${progress.remaining} LP to ${progress.next.name}` : "Highest crest unlocked. Enjoy the view."}</span><span>{progress.ceiling} LP</span></div>
    </div>
    <details className="rank-rules" id="rank-guide">
      <summary>How do ranks work?</summary>
      <p>Each photo check-in earns 20 League Points (LP). Your weekly crest grows with your progress. Undo or a rejected proof removes those points; a successful appeal restores them. LP resets every Monday; your past weeks stay saved.</p>
      <div className="rank-ladder">{RANKS.map((rank, index) => <div key={rank.name} className={`rank-step ${index > progress.index ? "inactive" : ""}`}>
        <RankCrest level={index} size={42} /><strong>{rank.name}</strong><span>{rank.days * habitCount * 20} LP</span>
      </div>)}</div>
      <p className="mt-3">Thresholds scale with your league&apos;s {habitCount} daily {habitCount === 1 ? "habit" : "habits"}. You can reach Legend with six full days&apos; worth of check-ins. No penalties for a day off.</p>
    </details>
  </section>;
}
