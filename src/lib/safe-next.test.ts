import { describe, expect, it } from "vitest";
import { nextFromRedirectTo, safeNext } from "./safe-next";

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

describe("nextFromRedirectTo", () => {
  it("unwraps the callback URL and drops the host", () => {
    expect(nextFromRedirectTo("https://a.example/auth/callback?next=%2Finvite%2Fabc")).toBe("/invite/abc");
    expect(nextFromRedirectTo("https://evil.com/x")).toBe("/");
    expect(nextFromRedirectTo("https://a.example/auth/callback?next=%2F%2Fevil.com")).toBe("/");
    expect(nextFromRedirectTo("/league/1")).toBe("/league/1");
    for (const bad of [undefined, "", "not a url"]) expect(nextFromRedirectTo(bad)).toBe("/");
  });
});
