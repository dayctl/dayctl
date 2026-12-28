import fs from "node:fs";

import { afterEach, describe, expect, it } from "vitest";
import { parseChangelog, releaseNotes } from "./changelog.mjs";
import { prepareRelease } from "./prepare.mjs";

import {
  fixtures,
  fixture,
  readFile,
  readFiles,
  writeFile,
  expectFilesUnchanged,
} from "./prepare.testSupport.mjs";

afterEach(() => {
  for (const root of fixtures) {
    fs.rmSync(root, { recursive: true, force: true });
  }

  fixtures.clear();
});

describe("release changelog", () => {
  it("serializes all release headings without dates", () => {
    const root = fixture();

    writeFile(
      root,
      "CHANGELOG.md",
      [
        "# Changelog",
        "",
        "## Unreleased",
        "",
        "- **Added:** A feature.",
        "",
        "## 0.1.4 - 2026-12-07",
        "",
        "- **Fixed:** Existing bug.",
        "",
      ].join("\n"),
    );

    prepareRelease({
      root,
      part: "patch",
      runChecks: false,
    });

    const source = readFile(root, "CHANGELOG.md");
    const changelog = parseChangelog(source);

    expect(source).toContain("## 0.1.5\n\n");
    expect(source).toContain("## 0.1.4\n\n");

    expect(changelog.unreleased).toEqual([]);

    expect(changelog.releases.every((release) => release.date === null)).toBe(true);

    expect(releaseNotes(changelog, "0.1.4")).toBe("- **Fixed:** Existing bug.");
  });

  it("rejects an empty Unreleased section", () => {
    const root = fixture();

    writeFile(
      root,
      "CHANGELOG.md",
      [
        "# Changelog",
        "",
        "## Unreleased",
        "",
        "## 0.1.4",
        "",
        "- **Fixed:** Existing bug.",
        "",
      ].join("\n"),
    );

    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        dryRun: true,
      }),
    ).toThrow("Unreleased must contain completed changes");

    expectFilesUnchanged(root, original);
  });

  it("rejects an already prepared release version", () => {
    const root = fixture();

    writeFile(
      root,
      "CHANGELOG.md",
      [
        "# Changelog",
        "",
        "## Unreleased",
        "",
        "- **Added:** A feature.",
        "",
        "## 0.1.5",
        "",
        "- **Fixed:** Already prepared.",
        "",
        "## 0.1.4",
        "",
        "- **Fixed:** Existing bug.",
        "",
      ].join("\n"),
    );

    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        dryRun: true,
      }),
    ).toThrow("Version 0.1.5 is already prepared");

    expectFilesUnchanged(root, original);
  });
});
