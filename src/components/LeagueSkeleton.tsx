/** First-load placeholder in the shape of the Tasks tab: header, switcher, today's list, bottom tabs. */
export default function Loading() {
  return <div role="status" aria-live="polite" aria-busy="true" className="app-skeleton">
    <span className="sr-only">Getting your league ready…</span>
    <div className="flex items-end justify-between" aria-hidden>
      <div><div className="skeleton" style={{ width: 120, height: 12 }} /><div className="skeleton mt-2" style={{ width: 150, height: 34 }} /></div>
      <div className="skeleton" style={{ width: 90, height: 40 }} />
    </div>
    <div className="skeleton" style={{ height: 44 }} aria-hidden />
    <div className="panel" aria-hidden>
      <div className="skeleton" style={{ width: 90, height: 18 }} />
      <div className="skeleton mt-3" style={{ height: 8 }} />
      {[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-3 mt-4">
        <div className="skeleton" style={{ width: 48, height: 48 }} />
        <div className="flex-1"><div className="skeleton" style={{ width: "55%", height: 14 }} /><div className="skeleton mt-2" style={{ width: "35%", height: 10 }} /></div>
      </div>)}
    </div>
    <div className="app-skeleton-nav" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <span key={i} className="skeleton" />)}</div>
  </div>;
}
