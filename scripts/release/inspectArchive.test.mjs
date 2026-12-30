import { describe, expect, it } from "vitest";
import { inspectArchive } from "./inspectArchive.mjs";
import { appArchive } from "./releaseFixtures.mjs";

const BOTH = ["arm64", "x86_64"];

describe("unsigned archive inspection", () => {
  it.each([[["arm64"]], [["x86_64"]], [BOTH]])("accepts an application for %s", (architectures) => {
    expect(() =>
      inspectArchive(appArchive("1.2.3", architectures), "1.2.3", architectures),
    ).not.toThrow();
  });

  it.each([
    ["another version", appArchive("1.2.2", ["arm64"]), "version metadata"],
    [
      "another application",
      appArchive("1.2.3", ["arm64"], { plist: { CFBundleIdentifier: "com.example" } }),
      "identifier",
    ],
    ["another architecture", appArchive("1.2.3", ["x86_64"]), "architecture mismatch"],
    ["a universal binary", appArchive("1.2.3", BOTH), "architecture mismatch"],
    [
      "a second executable",
      appArchive("1.2.3", ["arm64"], { files: [["dayctl.app/Contents/MacOS/other", "x"]] }),
      "ambiguous",
    ],
    ["no licenses", appArchive("1.2.3", ["arm64"], { licenses: [] }), "license"],
  ])("rejects %s", (_, archive, message) => {
    expect(() => inspectArchive(archive, "1.2.3", ["arm64"])).toThrow(message);
  });

  it("rejects bytes that are not an archive", () => {
    expect(() => inspectArchive(Buffer.from("not gzip"), "1.2.3", ["arm64"])).toThrow();
  });
});
