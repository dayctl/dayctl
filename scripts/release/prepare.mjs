import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { isStableVersion, parseChangelog, serializeEntry } from "./changelog.mjs";
import { readVersionMetadata } from "./versionMetadata.mjs";
import { recordMigrations, runMigrationHistoryCheck } from "../ci/migrations.mjs";

const FILES = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/gen/apple/project.yml",
  "src-tauri/gen/apple/dayctl_iOS/Info.plist",
  "CHANGELOG.md",
];

function bump(version, part) {
  if (!isStableVersion(version)) throw new Error("Application version must be stable semver.");
  const [major, minor, patch] = version.split(".").map(Number);
  return part === "major"
    ? `${major + 1}.0.0`
    : part === "minor"
      ? `${major}.${minor + 1}.0`
      : `${major}.${minor}.${patch + 1}`;
}

function updateVersions(contents, current, next) {
  const pkg = JSON.parse(contents.get("package.json"));
  pkg.version = next;
  contents.set("package.json", `${JSON.stringify(pkg, null, 2)}\n`);
  const config = JSON.parse(contents.get("src-tauri/tauri.conf.json"));
  config.version = next;
  contents.set("src-tauri/tauri.conf.json", `${JSON.stringify(config, null, 2)}\n`);
  contents.set(
    "src-tauri/Cargo.toml",
    contents.get("src-tauri/Cargo.toml").replace(/^version\s*=\s*"[^"]+"/m, `version = "${next}"`),
  );
  const lock = contents
    .get("src-tauri/Cargo.lock")
    .replace(/(\[\[package\]\]\nname = "dayctl"\nversion = ")[^"]+("\n)/, `$1${next}$2`);
  if (lock === contents.get("src-tauri/Cargo.lock") && current !== next)
    throw new Error("dayctl Cargo.lock entry was not updated.");
  contents.set("src-tauri/Cargo.lock", lock);

  for (const file of [
    "src-tauri/gen/apple/project.yml",
    "src-tauri/gen/apple/dayctl_iOS/Info.plist",
  ]) {
    const source = contents.get(file);
    const patterns = file.endsWith("project.yml")
      ? [/(CFBundleShortVersionString:\s*)([^\s]+)/, /(CFBundleVersion:\s*")([^"]+)(")/]
      : [
          /(<key>CFBundleShortVersionString<\/key>\s*<string>)([^<]+)(<\/string>)/,
          /(<key>CFBundleVersion<\/key>\s*<string>)([^<]+)(<\/string>)/,
        ];

    let updated = source;
    for (const pattern of patterns) {
      const match = pattern.exec(updated);
      if (!match || match[2] !== current) throw new Error(`${file} version metadata disagrees.`);
      updated = updated.replace(pattern, () => `${match[1]}${next}${match[3] ?? ""}`);
    }
    contents.set(file, updated);
  }
}

function serializeChangelog(changelog, version) {
  const historical = changelog.releases.map((release) =>
    [`## ${release.version}`, "", ...release.entries.map(serializeEntry)].join("\n"),
  );

  const prepared = [`## ${version}`, "", ...changelog.unreleased.map(serializeEntry)].join("\n");

  return ["# Changelog", "## Unreleased", prepared, ...historical].join("\n\n") + "\n";
}

export function prepareRelease({ root, part, dryRun = false, runChecks = true }) {
  if (!["patch", "minor", "major"].includes(part))
    throw new Error("Version part must be patch, minor, or major.");
  const original = new Map(
    FILES.map((file) => [file, fs.readFileSync(path.join(root, file), "utf8")]),
  );
  const contents = new Map(original);
  const current = readVersionMetadata(Object.fromEntries(contents));
  const changelog = parseChangelog(contents.get("CHANGELOG.md"));
  if (!changelog.unreleased.length) throw new Error("Unreleased must contain completed changes.");
  const next = bump(current, part);
  if (changelog.releases.some((release) => release.version === next))
    throw new Error(`Version ${next} is already prepared.`);
  contents.set("CHANGELOG.md", serializeChangelog(changelog, next));
  updateVersions(contents, current, next);
  const preparedVersion = readVersionMetadata(Object.fromEntries(contents));

  if (preparedVersion !== next) {
    throw new Error(
      `Prepared version metadata disagrees: expected ${next}, received ${preparedVersion}.`,
    );
  }
  const resulting = parseChangelog(contents.get("CHANGELOG.md"));
  const release = resulting.releases[0];
  if (
    release.version !== next ||
    release.date !== null ||
    release.entries.length !== changelog.unreleased.length
  )
    throw new Error("Prepared changelog validation failed.");
  const changed = FILES.filter((file) => contents.get(file) !== original.get(file));
  const result = { version: next, files: changed };
  if (dryRun) return result;
  try {
    for (const file of changed) fs.writeFileSync(path.join(root, file), contents.get(file));
    if (runChecks) {
      const check =
        typeof runChecks === "function"
          ? runChecks()
          : spawnSync("node", ["scripts/release/validate-release.mjs", `v${next}`], {
              cwd: root,
              stdio: "inherit",
            });
      if (check !== undefined && check !== true && check.status !== 0)
        throw new Error(
          `Release validation failed${check.error ? `: ${check.error.message}` : "."}`,
        );
    }
    return result;
  } catch (error) {
    for (const file of changed) fs.writeFileSync(path.join(root, file), original.get(file));
    throw error;
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
) {
  try {
    const [part, ...flags] = process.argv.slice(2);
    await runMigrationHistoryCheck(process.cwd());
    const result = prepareRelease({
      root: process.cwd(),
      part,
      dryRun: flags.includes("--dry-run"),
    });
    if (!flags.includes("--dry-run")) await recordMigrations(process.cwd(), `v${result.version}`);
    console.log(`Release ${result.version}`);
    console.log(`Affected files: ${result.files.join(", ")}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Release preparation failed.");
    process.exitCode = 1;
  }
}
