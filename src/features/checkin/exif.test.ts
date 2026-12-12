import { describe, expect, it } from "vitest";
import { parseExifDateTime, parseExifOffset, readCaptureTime } from "./exif";

describe("parseExifDateTime", () => {
  it("converts EXIF format to ISO wall-clock time", () => {
    expect(parseExifDateTime("2026:12:08 14:20:11")).toBe("2026-12-08T14:20:11");
    expect(parseExifDateTime("2026-12-08T14:20:11")).toBe("2026-12-08T14:20:11");
  });
  it("rejects blanks and placeholder dates", () => {
    expect(parseExifDateTime("0000:00:00 00:00:00")).toBeNull();
    expect(parseExifDateTime("    :  :     :  :  ")).toBeNull();
    expect(parseExifDateTime(undefined)).toBeNull();
    expect(parseExifDateTime("2026:13:01 10:00:00")).toBeNull();
  });
});

describe("parseExifOffset", () => {
  it("parses signed offsets to minutes", () => {
    expect(parseExifOffset("-07:00")).toBe(-420);
    expect(parseExifOffset("+05:30")).toBe(330);
    expect(parseExifOffset("+00:00")).toBe(0);
  });
  it("rejects nonsense", () => {
    expect(parseExifOffset("+15:00")).toBeNull();
    expect(parseExifOffset("07:00")).toBeNull();
    expect(parseExifOffset(null)).toBeNull();
  });
});

describe("readCaptureTime", () => {
  it("prefers DateTimeOriginal with its own offset", () => {
    expect(
      readCaptureTime({ DateTimeOriginal: "2026:12:08 07:01:02", OffsetTimeOriginal: "-07:00", CreateDate: "2020:01:01 00:00:00" }),
    ).toEqual({ takenLocal: "2026-12-08T07:01:02", offsetMin: -420 });
  });
  it("falls back to CreateDate, and to no offset", () => {
    expect(readCaptureTime({ CreateDate: "2026:12:08 07:01:02" })).toEqual({ takenLocal: "2026-12-08T07:01:02", offsetMin: null });
  });
  it("reports screenshots and stripped images as having no date", () => {
    expect(readCaptureTime({ ModifyDate: "2026:12:08 07:01:02" })).toEqual({ takenLocal: null, offsetMin: null });
    expect(readCaptureTime(undefined)).toEqual({ takenLocal: null, offsetMin: null });
  });
});
