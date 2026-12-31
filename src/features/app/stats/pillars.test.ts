import { describe, expect, it } from "vitest";
import { guessPillar, pillarStates, stageFor } from "./pillars";
import { weeklyQuests } from "../tasks/weekly";
import type { MyStats } from "../types";
import type { WeekState } from "@/features/progression/types";

describe("guessPillar", () => {
  it("maps common habits by keyword", () => {
    expect(guessPillar("Go to the gym")).toBe("body");
    expect(guessPillar("10k steps")).toBe("body");
    expect(guessPillar("Read 10 pages")).toBe("mind");
    expect(guessPillar("Wake up early")).toBe("rest");
    expect(guessPillar("Make something")).toBe("craft");
    expect(guessPillar("Call grandma")).toBe("heart");
    expect(guessPillar("Polish shoes")).toBe("craft"); // default
  });
});

describe("stageFor", () => {
  it("uses 0/3/10/25/50 thresholds", () => {
    expect(stageFor(0)).toMatchObject({ stage: 0, next: 3, progress: 0 });
    expect(stageFor(9)).toMatchObject({ stage: 1, next: 10 });
    expect(stageFor(50)).toMatchObject({ stage: 4, next: null, progress: 1 });
  });
});

const stats: MyStats = {
  today: "2026-03-04", total_points: 14, active_days: 11, current_streak: 2, best_streak: 5, weeks_played: 2,
  first_day: "2026-02-20", cheers_sent: 2, cheers_received: 1, shared_days: 4,
  habits: [
    { habit_id: "a", label: "Gym", total: 10, week: 2, pillar: null },
    { habit_id: "b", label: "Read", total: 4, week: 1, pillar: null },
  ],
};

describe("pillarStates", () => {
  it("scores habits, heart and grit, honouring overrides", () => {
    const by = Object.fromEntries(pillarStates(stats).map((s) => [s.pillar.id, s]));
    expect([by.body.points, by.mind.points, by.heart.points, by.grit.points]).toEqual([10, 4, 7, 11]);
    expect(by.body.stage).toBe(2);
    expect(by.rest.radius).toBeGreaterThan(0);
    const moved = Object.fromEntries(pillarStates(stats, { a: "rest" }).map((s) => [s.pillar.id, s.points]));
    expect([moved.body, moved.rest]).toEqual([0, 10]);
    // A saved choice from the server moves it too.
    const saved = Object.fromEntries(pillarStates({ ...stats, habits: [{ ...stats.habits[0], pillar: "mind" }, stats.habits[1]] }).map((s) => [s.pillar.id, s.points]));
    expect([saved.body, saved.mind]).toEqual([0, 14]);
  });
});

describe("weeklyQuests", () => {
  it("derives progress from the week", () => {
    const week = {
      habit_count: 2,
      members: [{ is_me: true, active_days: 3, points: 5 }],
      days: [{ points: 2, participants: 2 }, { points: 1, participants: 1 }, { points: 2, participants: 2 }],
    } as unknown as WeekState;
    const q = Object.fromEntries(weeklyQuests(week).map((x) => [x.id, x]));
    expect(q["show-up"]).toMatchObject({ current: 3, goal: 5, done: false });
    expect(q.perfect).toMatchObject({ current: 1, done: true });
    expect(q.duo).toMatchObject({ current: 2, goal: 3 });
    expect(q.volume).toMatchObject({ current: 5, goal: 8 });
  });
});

describe("heart habits", () => {
  it("guesses social habits as Heart and adds their check-ins to high-fives", () => {
    expect(guessPillar("Call mom")).toBe("heart");
    expect(guessPillar("Hang out with friends")).toBe("heart");
    const s = pillarStates({ habits: [{ habit_id: "h", label: "Text a friend", total: 4, week: 1, pillar: "heart" }],
      cheers_sent: 2, cheers_received: 1, shared_days: 3, active_days: 4 } as never);
    expect(s.find((p) => p.pillar.id === "heart")?.points).toBe(10);
  });
});
