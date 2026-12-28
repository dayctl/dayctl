import fs from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";
import { parseChangelog, releaseNotes } from "./changelog.mjs";
import { prepareRelease } from "./prepare.mjs";

import {
  RELEASE_FILES,
  INITIAL_VERSION,
  fixtures,
  fixture,
  readFile,
  readFiles,
  writeFile,
  expectFilesUnchanged,
  expectVersionMetadata,
} from "./prepare.testSupport.mjs";

afterEach(() => {
  for (const root of fixtures) {
    fs.rmSync(root, { recursive: true, force: true });
  }

  fixtures.clear();
});

describe("release preparation", () => {
  it.each([
    ["patch", "0.1.5"],
    ["minor", "0.2.0"],
    ["major", "1.0.0"],
  ])("prepares %s as %s", (part, version) => {
    const root = fixture();

    const result = prepareRelease({
      root,
      part,
      runChecks: false,
    });

    expect(result.version).toBe(version);

    expect(result.files).toHaveLength(RELEASE_FILES.length);

    expect(new Set(result.files)).toEqual(new Set(RELEASE_FILES));

    expectVersionMetadata(root, version);

    const source = readFile(root, "CHANGELOG.md");
    const changelog = parseChangelog(source);

    expect(source).toContain(`## ${version}\n\n`);

    expect(source).toContain("## 0.1.4\n\n- **Fixed:** Existing bug.");

    expect(changelog.unreleased).toEqual([]);

    expect(changelog.releases[0]).toMatchObject({
      version,
      date: null,
    });

    expect(releaseNotes(changelog, version)).toBe("- **Added:** A feature.");

    expect(releaseNotes(changelog, INITIAL_VERSION)).toBe("- **Fixed:** Existing bug.");
  });

  it("supports consecutive releases", () => {
    const root = fixture();

    prepareRelease({
      root,
      part: "patch",
      runChecks: false,
    });

    expectVersionMetadata(root, "0.1.5");

    const changelog = readFile(root, "CHANGELOG.md");

    writeFile(
      root,
      "CHANGELOG.md",
      changelog.replace("## Unreleased\n\n", "## Unreleased\n\n- **Fixed:** Another bug.\n\n"),
    );

    const result = prepareRelease({
      root,
      part: "patch",
      runChecks: false,
    });

    expect(result.version).toBe("0.1.6");

    expectVersionMetadata(root, "0.1.6");

    const prepared = parseChangelog(readFile(root, "CHANGELOG.md"));

    expect(prepared.releases.map((release) => release.version)).toEqual([
      "0.1.6",
      "0.1.5",
      "0.1.4",
    ]);

    expect(releaseNotes(prepared, "0.1.6")).toBe("- **Fixed:** Another bug.");

    expect(releaseNotes(prepared, "0.1.5")).toBe("- **Added:** A feature.");
  });

  it("validates written metadata before running the release validation", () => {
    const root = fixture();

    const runChecks = vi.fn(() => {
      expectVersionMetadata(root, "0.1.5");

      const changelog = parseChangelog(readFile(root, "CHANGELOG.md"));

      expect(changelog.releases[0].version).toBe("0.1.5");

      return true;
    });

    prepareRelease({
      root,
      part: "patch",
      runChecks,
    });

    expect(runChecks).toHaveBeenCalledTimes(1);
  });

  it("rejects unsupported version parts", () => {
    const root = fixture();
    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "invalid",
        runChecks: false,
      }),
    ).toThrow("Version part must be patch, minor, or major");

    expectFilesUnchanged(root, original);
  });
});
