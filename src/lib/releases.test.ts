import { describe, expect, it } from "vitest";
import { isNewerVersion, parseSemver } from "./releases";

describe("release version helpers", () => {
  it("parses standard semver tags with or without leading v", () => {
    expect(parseSemver("0.1.0")).toEqual([0, 1, 0]);
    expect(parseSemver("v0.2.0")).toEqual([0, 2, 0]);
    expect(parseSemver("v1.12.3-beta.1")).toEqual([1, 12, 3]);
    expect(parseSemver("invalid")).toBeNull();
  });

  it("correctly compares versions", () => {
    expect(isNewerVersion("0.1.0", "v0.2.0")).toBe(true);
    expect(isNewerVersion("0.1.0", "0.1.1")).toBe(true);
    expect(isNewerVersion("0.1.0", "1.0.0")).toBe(true);
    expect(isNewerVersion("0.1.0", "v0.1.0")).toBe(false);
    expect(isNewerVersion("0.2.0", "v0.1.9")).toBe(false);
  });
});
