import type { TabId } from "@/features/app/types";

const box = (width: number | string, height: number, more: React.CSSProperties = {}) =>
  <div className="skeleton" style={{ width, height, maxWidth: "100%", ...more }} />;

function Head({ kicker = true, side = 1 }: { kicker?: boolean; side?: number }) {
  return <div className="tab-head">
    <div>{kicker && box(120, 12, { borderRadius: 6, marginBottom: 8 })}{box(130, 32, { borderRadius: 10 })}</div>
    <div className="flex gap-2">{Array.from({ length: side }, (_, i) => <div key={i} className="skeleton" style={{ width: 42, height: 42, borderRadius: 14 }} />)}</div>
  </div>;
}
function Rows({ count, face = 42, round = true, height = 58 }: { count: number; face?: number; round?: boolean; height?: number }) {
  return <div className="grid gap-2">{Array.from({ length: count }, (_, i) => <div key={i} className="flex items-center gap-3" style={{ height, padding: "0 10px" }}>
    <div className="skeleton" style={{ width: face, height: face, borderRadius: round ? "50%" : 14, flexShrink: 0 }} />
    <div className="flex-1">{box("55%", 14, { borderRadius: 6 })}{box("32%", 10, { borderRadius: 6, marginTop: 7 })}</div>
  </div>)}</div>;
}

/** The gallery's own placeholder, also used while its first photos load. */
export function WinsSkeleton({ tiles = 9 }: { tiles?: number }) {
  return <div className="wins-grid" aria-hidden>{Array.from({ length: tiles }, (_, i) => <div key={i} className="win-tile skeleton" style={{ borderRadius: 0 }} />)}</div>;
}

const SHAPES: Record<TabId, () => React.ReactNode> = {
  tasks: () => <>
    <Head side={2} />
    {box("100%", 118, { borderRadius: 22 })}
    {box("100%", 46, { borderRadius: 16 })}
    <div className="panel">{box(90, 18, { borderRadius: 6 })}{box("100%", 8, { marginTop: 14 })}<div className="mt-3"><Rows count={3} face={52} round={false} height={78} /></div></div>
  </>,
  friends: () => <>
    <Head side={3} />
    {box("100%", 46, { borderRadius: 16 })}
    <div className="chat-list" style={{ padding: "4px 0" }}><Rows count={5} face={48} height={68} /></div>
  </>,
  league: () => <>
    <div className="clan-card skeleton" style={{ height: 344 }} />
    {box("100%", 46, { borderRadius: 16 })}
    <div className="panel">{box(110, 18, { borderRadius: 6, marginBottom: 12 })}<Rows count={3} /></div>
    <WinsSkeleton tiles={6} />
  </>,
  stats: () => <>
    <Head side={1} />
    {box("100%", 46, { borderRadius: 16 })}
    <div className="panel grid justify-items-center" style={{ height: 380, alignContent: "center" }}>
      <div className="skeleton" style={{ width: 240, height: 260, borderRadius: 0, clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)" }} /></div>
  </>,
  profile: () => <>
    <div className="me-card"><div className="skeleton" style={{ width: 94, height: 94, borderRadius: "50%" }} />{box(130, 32, { borderRadius: 10 })}{box(220, 14, { borderRadius: 6 })}</div>
    {[2, 1, 1].map((n, i) => <div key={i} className="settings" style={{ padding: "10px 6px" }}><Rows count={n} face={32} round={false} height={54} /></div>)}
  </>,
};

/** First-load placeholder in the shape of the tab that is about to appear. */
export default function LeagueSkeleton({ tab = "tasks" }: { tab?: TabId }) {
  return <div role="status" aria-live="polite" aria-busy="true" className="app app-skeleton">
    <span className="sr-only">Getting your league ready…</span>
    <div className="grid gap-[14px]" aria-hidden>{SHAPES[tab]()}</div>
    <div className="bottom-nav app-skeleton-nav" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <span key={i} className="nav-item"><span className="skeleton" /></span>)}</div>
  </div>;
}
