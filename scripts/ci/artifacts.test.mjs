import { describe, expect, it } from "vitest";
import { assertMacOSArchitectures } from "./artifacts.mjs";

describe("macOS artifact architectures", () => {
  it.each([
    ["arm64", ["arm64"]],
    ["x86_64", ["x86_64"]],
    ["x86_64 arm64", ["arm64", "x86_64"]],
    ["arm64 x86_64\n", ["x86_64", "arm64"]],
  ])("accepts matching architectures: %s", (actual, expected) => {
    expect(assertMacOSArchitectures(actual, expected)).toBe([...expected].sort().join(" "));
  });

  it.each([
    ["arm64", ["x86_64"]],
    ["x86_64", ["arm64"]],
    ["arm64 x86_64", ["arm64"]],
    ["arm64", ["arm64", "x86_64"]],
    ["arm64 arm64", ["arm64"]],
    ["arm64e", ["arm64"]],
    ["", ["arm64"]],
  ])("rejects mismatched architectures: %s", (actual, expected) => {
    expect(() => assertMacOSArchitectures(actual, expected)).toThrow(
      "Application architecture mismatch",
    );
  });

  it("preserves universal validation by default", () => {
    expect(assertMacOSArchitectures("x86_64 arm64")).toBe("arm64 x86_64");
  });

  it("rejects incomplete universal bundles by default", () => {
    expect(() => assertMacOSArchitectures("arm64")).toThrow("Application architecture mismatch");
  });
});
