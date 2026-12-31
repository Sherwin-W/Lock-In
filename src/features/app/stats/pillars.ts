import type { MyStats } from "../types";

export type PillarId = "body" | "mind" | "rest" | "craft" | "heart" | "grit";

export type Pillar = {
  id: PillarId;
  name: string;
  blurb: string;
  color: string; // main
  light: string; // background tint
  deep: string; // outline / text on light
  /** Five forms, cute -> cool. */
  stages: [string, string, string, string, string];
};

export const PILLARS: Pillar[] = [
  { id: "body", name: "Body", blurb: "Moving, sweating, stepping.", color: "#ff8a65", light: "#ffe6dc", deep: "#9c3b22",
    stages: ["Ember", "Flicker", "Blaze", "Firefox", "Phoenix"] },
  { id: "mind", name: "Mind", blurb: "Reading, studying, learning.", color: "#9b7bea", light: "#ece4ff", deep: "#4d3592",
    stages: ["Hoot", "Owlet", "Scholar", "Sage", "Archmage"] },
  { id: "rest", name: "Rest", blurb: "Sleep, calm and early mornings.", color: "#5fa8e8", light: "#dcefff", deep: "#215a8c",
    stages: ["Puff", "Drift", "Dreamer", "Moonling", "Nightkeeper"] },
  { id: "craft", name: "Craft", blurb: "Making, building, practising.", color: "#f2b632", light: "#fff1c9", deep: "#8a5f00",
    stages: ["Bolt", "Tinker", "Gearling", "Forgebot", "Titan"] },
  { id: "heart", name: "Heart", blurb: "Friends, high-fives and days shared.", color: "#f07fae", light: "#ffe3ef", deep: "#94275a",
    stages: ["Bun", "Buddy", "Charmer", "Heartguard", "Paladin"] },
  { id: "grit", name: "Grit", blurb: "Showing up, day after day.", color: "#58b67e", light: "#dcf3e4", deep: "#1f6b40",
    stages: ["Seed", "Sprout", "Sapling", "Oakheart", "Worldtree"] },
];

export const PILLAR_BY_ID = Object.fromEntries(PILLARS.map((p) => [p.id, p])) as Record<PillarId, Pillar>;

/** Points needed to reach each form (index = stage). */
export const STAGE_AT = [0, 3, 10, 25, 50] as const;

const KEYWORDS: [PillarId, RegExp][] = [
  ["body", /\b(move|moving|gym|run|jog|walk|step|steps|workout|work out|exercise|stretch|yoga|sport|lift|swim|bike|cycle|hike|push.?ups?|train|cardio|dance|10k|pilates|climb)/i],
  ["rest", /\b(sleep|wake|bed|early|meditat|breath|rest|nap|screen|phone|water|hydrat|calm|relax)/i],
  ["mind", /\b(read|study|learn|book|journal|language|duolingo|class|homework|lecture|podcast|news|pages?)/i],
  ["heart", /\b(friend|family|mom|dad|parents|call|text|message|hang out|together|group|volunteer|kind|thank|compliment|visit|date)/i],
  ["craft", /\b(make|create|build|draw|paint|music|code|coding|cook|clean|practi[cs]e|guitar|piano|sing|write|design|craft|knit|photo)/i],
];

export type HabitPillarId = Exclude<PillarId, "grit">;

/** Default pillar for a habit label that isn't in the task bank. Unknown habits go to Craft. */
export function guessPillar(label: string): HabitPillarId {
  for (const [id, re] of KEYWORDS) if (re.test(label)) return id as HabitPillarId;
  return "craft";
}

export type PillarState = {
  pillar: Pillar;
  points: number;
  stage: number; // 0..4
  next: number | null; // points for next stage
  progress: number; // 0..1 toward next stage (1 at max)
  /** Hexagon radius 0..1 */
  radius: number;
  sources: string[];
};

export function stageFor(points: number) {
  const stage = STAGE_AT.findLastIndex((t) => points >= t);
  const next = STAGE_AT[stage + 1] ?? null;
  const progress = next === null ? 1 : (points - STAGE_AT[stage]) / (next - STAGE_AT[stage]);
  return { stage, next, progress };
}

/**
 * Score each pillar. Habit pillars come from habit check-ins (mapping can be
 * overridden per habit); Heart = Heart habits + high-fives sent + received + shared days;
 * Grit = active days.
 */
export function pillarStates(stats: MyStats, overrides: Record<string, PillarId> = {}): PillarState[] {
  const points: Record<PillarId, number> = { body: 0, mind: 0, rest: 0, craft: 0, heart: 0, grit: 0 };
  const sources: Record<PillarId, string[]> = { body: [], mind: [], rest: [], craft: [], heart: [], grit: [] };
  for (const h of stats.habits) {
    const id = overrides[h.habit_id] ?? h.pillar ?? guessPillar(h.label);
    points[id] += h.total;
    sources[id].push(h.label);
  }
  points.heart += stats.cheers_sent + stats.cheers_received + stats.shared_days;
  sources.heart.push("High-fives sent", "High-fives received", "Days shared with a friend");
  points.grit = stats.active_days;
  sources.grit = ["Days you showed up"];
  return PILLARS.map((pillar) => {
    const { stage, next, progress } = stageFor(points[pillar.id]);
    return {
      pillar, points: points[pillar.id], stage, next, progress, sources: sources[pillar.id],
      radius: Math.max(0.08, Math.min(1, (stage + (next === null ? 0 : progress)) / 4)),
    };
  });
}

/** Plain-language "what counts" for the info markers. */
export const PILLAR_INFO: Record<PillarId, { counts: string; examples: string[]; scoring: string }> = {
  body: { counts: "Habits that get you moving.", scoring: "+1 for every check-in of a Body habit.",
    examples: ["Gym or workout", "Run, walk or 10k steps", "Yoga, stretching or pilates", "Swim, bike, hike or climb", "Sports or dance"] },
  mind: { counts: "Habits that feed your brain.", scoring: "+1 for every check-in of a Mind habit.",
    examples: ["Read 10 pages", "Study or homework", "Duolingo or a language", "Journal", "A class, lecture or podcast"] },
  rest: { counts: "Habits that recharge you.", scoring: "+1 for every check-in of a Rest habit.",
    examples: ["Wake up early", "In bed on time", "Meditate or breathe", "Less screen or phone time", "Drink water"] },
  craft: { counts: "Habits where you make or practise something. Anything that fits nowhere else lands here too.", scoring: "+1 for every check-in of a Craft habit.",
    examples: ["Practise guitar or piano", "Code or design", "Cook a meal", "Draw, paint or write", "Clean or build something"] },
  heart: { counts: "Being there for your friends, and doing things together.",
    scoring: "+1 for every check-in of a Heart habit, +1 per high-five you send or get, +1 per day you and a friend both checked in.",
    examples: ["Text a friend or call family", "A group walk or game night", "Send or get a high-five", "Check in on the same day as a friend"] },
  grit: { counts: "Showing up at all.", scoring: "+1 for every day you check in at least once.",
    examples: ["Any check-in on any day", "Long streaks grow it fastest"] },
};
