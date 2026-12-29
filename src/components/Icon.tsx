export function Icon({ name, size = 20 }: { name: "spark" | "arrow" | "check" | "people" | "clock" | "share" | "leaf"; size?: number }) {
  const paths = {
    spark: "m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z",
    arrow: "M5 12h14m-6-6 6 6-6 6",
    check: "m5 12 4 4L19 6",
    people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-2a7 7 0 0 1 14 0v2m1-16a4 4 0 0 1 0 7m2 3a5 5 0 0 1 3 4v2",
    clock: "M12 8v5l3 2m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    share: "M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7",
    leaf: "M5 19C0 8 9 3 21 3c0 13-5 20-16 16Zm0 0 9-9",
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
