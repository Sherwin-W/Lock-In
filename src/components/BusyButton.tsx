"use client";

/**
 * A button that shows its own spinner while it works. It keeps its size, and
 * can't be pressed again until the work is finished.
 */
export function BusyButton({ busy, label, children, className = "", disabled, ...rest }: React.ComponentProps<"button"> & {
  busy: boolean;
  /** What a screen reader hears while it works, e.g. "Saving…". */
  label: string;
}) {
  return <button {...rest} disabled={busy || disabled} aria-busy={busy || undefined} className={`${className} busy-button`}>
    <span className="busy-text" aria-hidden={busy || undefined}>{children}</span>
    {busy && <span className="busy-spin"><span className="sr-only">{label}</span></span>}
  </button>;
}
