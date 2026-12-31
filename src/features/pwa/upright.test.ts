import { describe, expect, it } from "vitest";
import { isSidewaysPhone, keyboardInsets } from "./upright";

const phone = { touchOnly: true, shortSide: 390 };
describe("phone held sideways", () => {
  it("goes by the screen", () => {
    expect(isSidewaysPhone({ ...phone, type: "landscape-primary", angle: 90 })).toBe(true);
    expect(isSidewaysPhone({ ...phone, type: "portrait-primary", angle: 0 })).toBe(false);
    expect(isSidewaysPhone({ ...phone, angle: -90 })).toBe(true); // older iPhones
  });
  it("never bothers computers or tablets", () => {
    expect(isSidewaysPhone({ touchOnly: false, shortSide: 400, type: "landscape-primary" })).toBe(false);
    expect(isSidewaysPhone({ touchOnly: true, shortSide: 820, type: "landscape-primary" })).toBe(false);
  });
});

describe("keyboard", () => {
  it("reports what it covers", () => {
    expect(keyboardInsets(844, { height: 508, offsetTop: 0, scale: 1 })).toEqual({ top: 0, bottom: 336 });
    expect(keyboardInsets(844, { height: 508, offsetTop: 100, scale: 1 })).toEqual({ top: 100, bottom: 236 });
  });
  it("isn't fooled by a browser bar or by zooming in", () => {
    expect(keyboardInsets(844, { height: 780, offsetTop: 0, scale: 1 })).toBeNull();
    expect(keyboardInsets(844, { height: 422, offsetTop: 0, scale: 2 })).toBeNull();
  });
});
