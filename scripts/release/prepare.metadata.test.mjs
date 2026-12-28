import fs from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import { prepareRelease } from "./prepare.mjs";
import { readVersionMetadata } from "./versionMetadata.mjs";
import {
  VERSION_FILES,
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

describe("release metadata validation", () => {
  it("rejects inconsistent application versions before writing", () => {
    const root = fixture();

    writeFile(root, "src-tauri/tauri.conf.json", '{"version":"0.1.3"}\n');

    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        dryRun: true,
      }),
    ).toThrow("metadata disagrees");

    expectFilesUnchanged(root, original);
  });

  it.each([
    [
      "src-tauri/gen/apple/project.yml",
      "CFBundleShortVersionString: 0.1.4",
      "CFBundleShortVersionString: 0.1.3",
    ],
    ["src-tauri/gen/apple/project.yml", 'CFBundleVersion: "0.1.4"', 'CFBundleVersion: "0.1.3"'],
    [
      "src-tauri/gen/apple/dayctl_iOS/Info.plist",
      "<key>CFBundleShortVersionString</key>\n<string>0.1.4</string>",
      "<key>CFBundleShortVersionString</key>\n<string>0.1.3</string>",
    ],
    [
      "src-tauri/gen/apple/dayctl_iOS/Info.plist",
      "<key>CFBundleVersion</key>\n<string>0.1.4</string>",
      "<key>CFBundleVersion</key>\n<string>0.1.3</string>",
    ],
  ])("rejects stale iOS metadata in %s", (file, previous, replacement) => {
    const root = fixture();

    writeFile(root, file, readFile(root, file).replace(previous, replacement));

    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        runChecks: false,
      }),
    ).toThrow("metadata disagrees");

    expectFilesUnchanged(root, original);
  });

  it("rejects corrupted iOS project version metadata", () => {
    const root = fixture();
    const file = "src-tauri/gen/apple/project.yml";

    writeFile(
      root,
      file,
      readFile(root, file).replace(
        "CFBundleShortVersionString: 0.1.4",
        () => "CFBundleShortVersionString: 0.1.4$3",
      ),
    );

    const original = readFiles(root);

    expect(() => readVersionMetadata(readFiles(root, VERSION_FILES))).toThrow("metadata disagrees");

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        dryRun: true,
      }),
    ).toThrow("metadata disagrees");

    expectFilesUnchanged(root, original);
  });

  it("rejects missing iOS version metadata", () => {
    const root = fixture();
    const file = "src-tauri/gen/apple/project.yml";

    writeFile(root, file, readFile(root, file).replace(/^\s*CFBundleShortVersionString:.*$/m, ""));

    const original = readFiles(root);

    expect(() =>
      prepareRelease({
        root,
        part: "patch",
        dryRun: true,
      }),
    ).toThrow("metadata disagrees");

    expectFilesUnchanged(root, original);
  });
});
