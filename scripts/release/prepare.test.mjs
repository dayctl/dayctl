import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseChangelog, releaseNotes } from "./changelog.mjs";
import { prepareRelease } from "./prepare.mjs";
import { readVersionMetadata } from "./versionMetadata.mjs";

const VERSION_FILES = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/gen/apple/project.yml",
  "src-tauri/gen/apple/dayctl_iOS/Info.plist",
];

const RELEASE_FILES = [...VERSION_FILES, "CHANGELOG.md"];

const INITIAL_VERSION = "0.1.4";
const fixtures = new Set();

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dayctl-release-"));

  fixtures.add(root);

  fs.mkdirSync(path.join(root, "src-tauri/gen/apple/dayctl_iOS"), { recursive: true });

  fs.writeFileSync(path.join(root, "package.json"), `{"version":"${INITIAL_VERSION}"}\n`);

  fs.writeFileSync(
    path.join(root, "src-tauri/tauri.conf.json"),
    `{"version":"${INITIAL_VERSION}"}\n`,
  );

  fs.writeFileSync(
    path.join(root, "src-tauri/Cargo.toml"),
    `[package]\nname = "dayctl"\nversion = "${INITIAL_VERSION}"\n`,
  );

  fs.writeFileSync(
    path.join(root, "src-tauri/Cargo.lock"),
    [
      "[[package]]",
      'name = "unrelated"',
      'version = "1.2.3"',
      "",
      "[[package]]",
      'name = "dayctl"',
      `version = "${INITIAL_VERSION}"`,
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(root, "src-tauri/gen/apple/project.yml"),
    [
      "targets:",
      "  dayctl_iOS:",
      "    settings:",
      "      base:",
      `        CFBundleShortVersionString: ${INITIAL_VERSION}`,
      `        CFBundleVersion: "${INITIAL_VERSION}"`,
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(root, "src-tauri/gen/apple/dayctl_iOS/Info.plist"),
    [
      "<key>CFBundleShortVersionString</key>",
      `<string>${INITIAL_VERSION}</string>`,
      "<key>CFBundleVersion</key>",
      `<string>${INITIAL_VERSION}</string>`,
      "",
    ].join("\n"),
  );

  fs.writeFileSync(
    path.join(root, "CHANGELOG.md"),
    [
      "# Changelog",
      "",
      "## Unreleased",
      "",
      "- **Added:** A feature.",
      "",
      `## ${INITIAL_VERSION}`,
      "",
      "- **Fixed:** Existing bug.",
      "",
    ].join("\n"),
  );

  return root;
}

function readFile(root, file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

function readFiles(root, files = RELEASE_FILES) {
  return Object.fromEntries(files.map((file) => [file, readFile(root, file)]));
}

function writeFile(root, file, contents) {
  fs.writeFileSync(path.join(root, file), contents);
}

function expectFilesUnchanged(root, original) {
  for (const [file, contents] of Object.entries(original)) {
    expect(readFile(root, file), file).toBe(contents);
  }
}

function expectVersionMetadata(root, version) {
  const metadata = readFiles(root, VERSION_FILES);

  expect(readVersionMetadata(metadata)).toBe(version);

  expect(JSON.parse(metadata["package.json"]).version).toBe(version);

  expect(JSON.parse(metadata["src-tauri/tauri.conf.json"]).version).toBe(version);

  expect(metadata["src-tauri/Cargo.toml"]).toContain(`version = "${version}"\n`);

  expect(metadata["src-tauri/Cargo.lock"]).toContain(`name = "dayctl"\nversion = "${version}"\n`);

  expect(metadata["src-tauri/Cargo.lock"]).toContain('name = "unrelated"\nversion = "1.2.3"\n');

  const project = metadata["src-tauri/gen/apple/project.yml"];

  expect(project).toContain(`CFBundleShortVersionString: ${version}\n`);

  expect(project).toContain(`CFBundleVersion: "${version}"\n`);

  const plist = metadata["src-tauri/gen/apple/dayctl_iOS/Info.plist"];

  expect(plist).toContain(`<key>CFBundleShortVersionString</key>\n<string>${version}</string>`);

  expect(plist).toContain(`<key>CFBundleVersion</key>\n<string>${version}</string>`);

  for (const [file, contents] of Object.entries(metadata)) {
    expect(contents, file).not.toMatch(/\$[123]/);
  }
}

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
