export const LP_PER_CHECKIN = 20;
export const RANKS = [
  { name: "Seedling", days: 0, color: "#84b7a2", light: "#d8efe2", description: "Every adventure starts somewhere." },
  { name: "Scout", days: 1, color: "#e8a36d", light: "#ffe5c5", description: "Your first full day's worth of wins." },
  { name: "Trailblazer", days: 3, color: "#9a88d5", light: "#e8dffa", description: "Small steps are becoming a rhythm." },
  { name: "Stargazer", days: 5, color: "#689fc9", light: "#d9ecfb", description: "Look how far you've come." },
  { name: "Legend", days: 6, color: "#d5a13d", light: "#fff0b5", description: "A week worth remembering." },
] as const;

export function rankProgress(points: number, habitCount: number) {
  const lp = Math.max(0, points) * LP_PER_CHECKIN;
  const unit = Math.max(1, habitCount) * LP_PER_CHECKIN;
  const index = RANKS.findLastIndex((rank) => lp >= rank.days * unit);
  const rank = RANKS[index];
  const next = RANKS[index + 1];
  const floor = rank.days * unit;
  const ceiling = next ? next.days * unit : 7 * unit;
  return { lp, index, rank, next, floor, ceiling,
    remaining: Math.max(0, ceiling - lp),
    percent: Math.min(100, Math.max(0, (lp - floor) / (ceiling - floor) * 100)),
  };
}
