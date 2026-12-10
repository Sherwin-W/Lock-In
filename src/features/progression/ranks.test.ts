import { describe, expect, it } from "vitest";
import { rankProgress } from "./ranks";

describe("weekly crests", () => {
  it.each([1, 2, 3, 4, 5])("scales every rank to a %i-habit league", (habits) => {
    expect(rankProgress(0, habits).index).toBe(0);
    expect(rankProgress(habits - 1, habits).index).toBe(0);
    expect(rankProgress(habits, habits).index).toBe(1);
    expect(rankProgress(habits * 3, habits).index).toBe(2);
    expect(rankProgress(habits * 5, habits).index).toBe(3);
    expect(rankProgress(habits * 6, habits).index).toBe(4);
    expect(rankProgress(habits * 7, habits).percent).toBe(100);
  });
  it("removes exactly the same LP on undo and handles empty input", () => {
    const completed = rankProgress(3, 3);
    const undone = rankProgress(2, 3);
    expect(completed.lp - undone.lp).toBe(20);
    expect(undone.index).toBe(0);
    expect(rankProgress(-1, 0)).toMatchObject({ lp: 0, index: 0, percent: 0 });
  });
});
