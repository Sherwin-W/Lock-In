import { describe, expect, it } from "vitest";
import { formatWeekRange } from "./format";

describe("formatWeekRange", () => {
  it("formats a Monday–Sunday range without time zone drift", () => {
    expect(formatWeekRange("2026-03-02", "2026-03-08")).toBe("Mar 2 – Mar 8");
  });
  it("handles month and year boundaries", () => {
    expect(formatWeekRange("2026-12-28", "2027-01-03")).toBe("Dec 28 – Jan 3");
  });
});
