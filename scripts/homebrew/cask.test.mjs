import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  assertOnlyVersionAndChecksumChanged,
  compareVersions,
  parseAssetDigest,
  validateGeneratedCask,
  readCaskVersionAndChecksum,
  requirePublishedRelease,
  selectUniversalDmg,
  updateCaskText,
  validateSha256,
  versionFromTag,
} from "./cask.mjs";

const cask = readFileSync("scripts/homebrew/fixtures/yellowey.rb", "utf8");
const checksum = readCaskVersionAndChecksum(cask).sha256;
const dmg = (version) => ({
  id: 2,
  name: `yellowey_${version}_universal.dmg`,
  state: "uploaded",
  size: 20,
  browser_download_url: `https://github.com/yllwey/yellowey/releases/download/v${version}/yellowey_${version}_universal.dmg`,
});

describe("Homebrew release validation", () => {
  it("accepts canonical published releases and exact universal DMG", () => {
    const release = {
      id: 12,
      tag_name: "v0.1.9",
      draft: false,
      prerelease: false,
      assets: [dmg("0.1.9")],
    };
    expect(requirePublishedRelease(release, "v0.1.9")).toBe("0.1.9");
    expect(selectUniversalDmg(release, "0.1.9")).toEqual(release.assets[0]);
    expect(versionFromTag("v0.1.9")).toBe("0.1.9");
  });

  it.each(["0.1.9", "v0.1", "v0.1.9-rc.1", "v01.1.9", "v0.1.9+build"])(
    "rejects malformed or noncanonical tag %s",
    (tag) => expect(() => versionFromTag(tag)).toThrow(),
  );

  it("rejects draft, prerelease, and mismatched releases", () => {
    for (const release of [
      { id: 1, tag_name: "v0.1.9", draft: true, prerelease: false },
      { id: 1, tag_name: "v0.1.9", draft: false, prerelease: true },
      { id: 1, tag_name: "v0.1.8", draft: false, prerelease: false },
    ]) {
      expect(() => requirePublishedRelease(release, "v0.1.9")).toThrow();
    }
  });

  it("rejects missing, duplicate, or invalid DMG assets", () => {
    const valid = dmg("0.1.9");
    expect(() => selectUniversalDmg({ assets: [] }, "0.1.9")).toThrow(/exactly one/);
    expect(() => selectUniversalDmg({ assets: [valid, valid] }, "0.1.9")).toThrow(/exactly one/);
    expect(() => selectUniversalDmg({ assets: [{ ...valid, size: 0 }] }, "0.1.9")).toThrow();
  });

  it("rejects assets pointing outside the canonical release", () => {
    const hostile = { ...dmg("0.1.9"), browser_download_url: "https://example.test/x.dmg" };
    expect(() => selectUniversalDmg({ assets: [hostile] }, "0.1.9")).toThrow(/download location/);
    const missing = { ...dmg("0.1.9"), browser_download_url: undefined };
    expect(() => selectUniversalDmg({ assets: [missing] }, "0.1.9")).toThrow(/download location/);
  });

  it("compares versions semantically, not lexicographically", () => {
    expect(compareVersions("0.2.2", "0.10.0")).toBe(-1);
    expect(() => updateCaskText(cask.replace("0.1.8", "0.2.2"), "0.2.0", checksum)).toThrow(
      /downgrade/,
    );
  });

  it("parses GitHub digests and rejects malformed ones", () => {
    expect(parseAssetDigest({ digest: `sha256:${checksum}` })).toBe(checksum);
    expect(parseAssetDigest({})).toBeNull();
    expect(() => parseAssetDigest({ digest: "md5:abc" })).toThrow(/malformed/);
  });

  it("accepts only version and checksum changes in a generated cask", () => {
    const next = updateCaskText(cask, "0.2.2", "c".repeat(64)).source;
    expect(() => assertOnlyVersionAndChecksumChanged(cask, next)).not.toThrow();
    expect(() => validateGeneratedCask(next, "0.2.2", "c".repeat(64))).not.toThrow();
    expect(() => validateGeneratedCask(next, "0.2.2", "d".repeat(64))).toThrow();
    expect(() =>
      assertOnlyVersionAndChecksumChanged(
        cask,
        next.replace("auto_updates true", "auto_updates false"),
      ),
    ).toThrow(/unexpectedly/);
    expect(updateCaskText(cask, "0.2.2", "c".repeat(64)).source).toBe(next);
  });

  it("validates checksums, rejects downgrades, and makes same-version runs idempotent", () => {
    expect(validateSha256(checksum)).toBe(checksum);
    expect(() => validateSha256("not-a-checksum")).toThrow();
    expect(compareVersions("0.10.0", "0.9.9")).toBe(1);
    expect(updateCaskText(cask, "0.1.8", checksum)).toEqual({ source: cask, changed: false });
    expect(() => updateCaskText(cask, "0.1.7", checksum)).toThrow(/downgrade/);
    expect(() => updateCaskText(cask, "0.1.8", "b".repeat(64))).toThrow(/different checksum/);
  });

  it("updates only version and checksum while preserving unrelated cask fields", () => {
    const updated = updateCaskText(cask, "0.1.9", "b".repeat(64));
    expect(updated.changed).toBe(true);
    expect(updated.source).toContain('version "0.1.9"');
    expect(updated.source).toContain(`sha256 "${"b".repeat(64)}"`);
    expect(
      updated.source
        .replace('version "0.1.9"', 'version "0.1.8"')
        .replace(`sha256 "${"b".repeat(64)}"`, `sha256 "${checksum}"`),
    ).toBe(cask);
  });

  it("rejects unexpected cask structure", () => {
    expect(() =>
      updateCaskText(cask.replace("auto_updates true", "auto_updates false"), "0.1.9", checksum),
    ).toThrow();
    expect(() =>
      updateCaskText(cask.replace('app "yellowey.app"', 'app "other.app"'), "0.1.9", checksum),
    ).toThrow();
    expect(() => updateCaskText(`${cask}  version "0.1.8"\n`, "0.1.9", checksum)).toThrow();
  });
});
