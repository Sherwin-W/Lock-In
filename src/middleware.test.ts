import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { config } from "./middleware";

const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("middleware matcher", () => {
  it.each([
    "/manifest.webmanifest",
    "/sw.js",
    "/sw.js?v=abc",
    "/version.json",
    "/offline.html",
    "/icons/icon-192.png",
    "/icons/apple-touch-icon.png",
  ])("leaves %s public", (url) => expect(runs(url)).toBe(false));

  it.each(["/", "/login", "/league/abc", "/invite/abc", "/auth/callback?code=x", "/sw.js/x", "/swxjs", "/offline.html.bak", "/iconsecret"])(
    "still guards %s",
    (url) => expect(runs(url)).toBe(true),
  );
});
