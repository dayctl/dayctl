import fs from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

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

describe("release dry run", () => {
  it("reports all affected files without modifying them", () => {
    const root = fixture();
    const original = readFiles(root);
    const runChecks = vi.fn();

    const result = prepareRelease({
      root,
      part: "patch",
      dryRun: true,
      runChecks,
    });

    expect(result.version).toBe("0.1.5");

    expect(new Set(result.files)).toEqual(new Set(RELEASE_FILES));

    expectFilesUnchanged(root, original);

    expectVersionMetadata(root, INITIAL_VERSION);

    expect(runChecks).not.toHaveBeenCalled();
  });

  it("produces the same result as actual preparation", () => {
    const root = fixture();

    const preview = prepareRelease({
      root,
      part: "patch",
      dryRun: true,
    });

    const actual = prepareRelease({
      root,
      part: "patch",
      runChecks: false,
    });

    expect(actual).toEqual(preview);

    expectVersionMetadata(root, "0.1.5");
  });
});

describe("release rollback", () => {
  it("restores every affected file after a thrown check error", () => {
    const root = fixture();
    const original = readFiles(root);

    writeFile(root, "unrelated.txt", "keep");

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        runChecks: () => {
          throw new Error("failed");
        },
      }),
    ).toThrow("failed");

    expectFilesUnchanged(root, original);

    expectVersionMetadata(root, INITIAL_VERSION);

    expect(readFile(root, "unrelated.txt")).toBe("keep");
  });

  it("restores every affected file after a nonzero exit status", () => {
    const root = fixture();
    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        runChecks: () => ({
          status: 1,
        }),
      }),
    ).toThrow("Release validation failed");

    expectFilesUnchanged(root, original);

    expectVersionMetadata(root, INITIAL_VERSION);
  });
});
