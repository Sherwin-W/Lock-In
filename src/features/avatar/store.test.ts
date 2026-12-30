import { expect, it } from "vitest";
import { reconcile } from "./store";

it("keeps a working URL, and takes the new one for a new picture, an old URL or a removal", () => {
  const held = reconcile({}, { a: { path: "a/1", url: "u1" }, b: { path: "b/1", url: "" } }, 0);
  const again = reconcile(held, { a: { path: "a/1", url: "u2" }, b: { path: "b/1", url: "ok" } }, 1000);
  expect([again.a.url, again.b.url]).toEqual(["u1", "ok"]);
  expect(reconcile(held, { a: { path: "a/2", url: "u2" } }, 1000)).toEqual({ a: { path: "a/2", url: "u2", at: 1000 } });
  expect(reconcile(held, { a: { path: "a/1", url: "u3" } }, 50 * 60_000).a.url).toBe("u3");
});
