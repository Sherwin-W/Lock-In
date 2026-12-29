import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logAuthFailure } from "@/lib/auth-log";
import { authMessage } from "./messages";

afterEach(() => vi.restoreAllMocks());

describe("authMessage", () => {
  it("tells failure kinds apart", () => {
    expect(authMessage(new AuthApiError("x", 400, "invalid_credentials"))).toMatch(/don't match/);
    expect(authMessage(new AuthApiError("x", 400, "email_not_confirmed"))).toMatch(/never activated/);
    expect(authMessage(new AuthRetryableFetchError("x", 503))).toMatch(/couldn't reach/);
    expect(authMessage(new AuthApiError("x", 429, undefined))).toMatch(/Too many/);
  });

  it("never shows Supabase's own text", () => {
    expect(authMessage(new AuthApiError("secret detail", 500, "unexpected_failure"))).not.toMatch(/secret/);
  });
});

describe("logAuthFailure", () => {
  it("logs the code but not the message", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logAuthFailure("sign_in", new AuthApiError("a@example.com is invalid", 400, "email_address_invalid"));
    const line = warn.mock.calls[0][0] as string;
    expect(JSON.parse(line)).toMatchObject({ event: "auth_failure", stage: "sign_in", code: "email_address_invalid" });
    expect(line).not.toContain("example.com");
  });
});
