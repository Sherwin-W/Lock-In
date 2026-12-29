export default function Loading() {
  return <div role="status" aria-live="polite" aria-busy="true"><p className="eyebrow my-8">Getting your league ready…</p><div className="league-grid" aria-hidden="true"><div className="card skeleton-card"><div className="skeleton w-2/5 h-8 mb-8" />{[1,2,3].map((i) => <div key={i} className="skeleton h-20 mb-3" />)}</div><div className="card skeleton-card"><div className="skeleton h-36" /><div className="skeleton h-3 mt-6" /></div></div></div>;
}
