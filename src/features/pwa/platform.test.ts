import { describe, expect, it } from "vitest";
import { manualPlatform } from "./platform";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

describe("manualPlatform", () => {
  it.each([
    ["iPhone Safari", `${IOS} Version/18.5 Mobile/15E148 Safari/604.1`, 5, "ios-safari"],
    ["iPhone Chrome", `${IOS} CriOS/140.0 Mobile/15E148 Safari/604.1`, 5, "ios-browser"],
    ["iPhone in-app browser", `${IOS} Mobile/15E148 Instagram 300.0`, 5, "ios-browser"],
    ["iPad posing as a Mac", `${MAC} Version/18.5 Safari/605.1.15`, 5, "ios-safari"],
    ["Mac Safari", `${MAC} Version/18.5 Safari/605.1.15`, 0, "mac-safari"],
    ["old Mac Safari", `${MAC} Version/16.6 Safari/605.1.15`, 0, null],
    ["Mac Chrome", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", 0, null],
    ["Android Chrome", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", 5, null],
    ["Android Firefox", "Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0", 5, "android-firefox"],
  ])("%s", (_name, ua, touch, expected) => {
    expect(manualPlatform(ua, touch)).toBe(expected);
  });
});
