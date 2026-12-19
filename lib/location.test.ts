import { describe, expect, it } from "vitest";
import { locationMatches, normalizeLocation } from "./location";

describe("location matching", () => {
  it("matches a full address even when the public dataset repeats municipality fields", () => {
    expect(locationMatches("東京都千代田区", ["東京都", "千代田", "東京都　千代田区丸の内２丁目"])).toBe(true);
  });

  it("normalizes full-width characters and administrative suffixes", () => {
    expect(normalizeLocation(" 大阪府 大阪市 北区 ")).toBe("大阪大阪北");
  });

  it("does not match an empty query", () => {
    expect(locationMatches("　", ["東京都", "千代田区"])).toBe(false);
  });
});
