import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect } from "vitest";

import { readVersionMetadata } from "./versionMetadata.mjs";

export const VERSION_FILES = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/gen/apple/project.yml",
  "src-tauri/gen/apple/dayctl_iOS/Info.plist",
];

export const RELEASE_FILES = [...VERSION_FILES, "CHANGELOG.md"];

export const INITIAL_VERSION = "0.1.4";
export const fixtures = new Set();

export function fixture() {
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

export function readFile(root, file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

export function readFiles(root, files = RELEASE_FILES) {
  return Object.fromEntries(files.map((file) => [file, readFile(root, file)]));
}

export function writeFile(root, file, contents) {
  fs.writeFileSync(path.join(root, file), contents);
}

export function expectFilesUnchanged(root, original) {
  for (const [file, contents] of Object.entries(original)) {
    expect(readFile(root, file), file).toBe(contents);
  }
}

export function expectVersionMetadata(root, version) {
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
