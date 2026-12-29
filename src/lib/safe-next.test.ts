import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-origin paths", () => {
    expect(safeNext("/invite/abc")).toBe("/invite/abc");
    expect(safeNext("/league/1?x=1")).toBe("/league/1?x=1");
  });
  it("rejects external or malformed targets", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "evil", "", null, undefined]) {
      expect(safeNext(bad as string | null | undefined)).toBe("/");
    }
  });
});
