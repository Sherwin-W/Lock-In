import { describe, expect, it, vi } from "vitest";
import { beginNavigation, navigation } from "./nav-progress";

describe("navigation progress", () => {
  it("is busy until everything that started has ended", () => {
    const seen = vi.fn();
    const stop = navigation.subscribe(seen);
    const a = beginNavigation(), b = beginNavigation();
    expect(navigation.busy()).toBe(true);
    a();
    expect(navigation.busy()).toBe(true);
    b();
    expect(navigation.busy()).toBe(false);
    expect(seen).toHaveBeenCalledTimes(4);
    stop();
  });
  it("ignores a second end, so a cancelled page change can't hide another one", () => {
    const a = beginNavigation(), b = beginNavigation();
    a(); a();
    expect(navigation.busy()).toBe(true);
    b();
    expect(navigation.busy()).toBe(false);
  });
});
