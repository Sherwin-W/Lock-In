const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Mar 2 – Mar 8" from two YYYY-MM-DD strings (no time zone shifting). */
export function formatWeekRange(start: string, end: string): string {
  const d = (s: string) => fmt.format(new Date(`${s}T00:00:00Z`));
  return `${d(start)} – ${d(end)}`;
}
