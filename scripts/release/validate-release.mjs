import fs from "node:fs";
import crypto from "node:crypto";
import { isStableVersion, parseChangelog, releaseNotes } from "./changelog.mjs";
import { readVersionMetadata } from "./versionMetadata.mjs";

const tag = process.argv[2] ?? process.env.RELEASE_TAG;
const version = tag?.startsWith("v") ? tag.slice(1) : "";
if (!isStableVersion(version) || tag !== `v${version}`)
  throw new Error("Release tag must be vMAJOR.MINOR.PATCH.");
const applicationVersion = readVersionMetadata({
  "package.json": fs.readFileSync("package.json", "utf8"),
  "src-tauri/tauri.conf.json": fs.readFileSync("src-tauri/tauri.conf.json", "utf8"),
  "src-tauri/Cargo.toml": fs.readFileSync("src-tauri/Cargo.toml", "utf8"),
  "src-tauri/Cargo.lock": fs.readFileSync("src-tauri/Cargo.lock", "utf8"),
  "src-tauri/gen/apple/project.yml": fs.readFileSync("src-tauri/gen/apple/project.yml", "utf8"),
  "src-tauri/gen/apple/dayctl_iOS/Info.plist": fs.readFileSync(
    "src-tauri/gen/apple/dayctl_iOS/Info.plist",
    "utf8",
  ),
});
if (applicationVersion !== version)
  throw new Error("Release tag and application versions disagree.");
const changelog = parseChangelog(fs.readFileSync("CHANGELOG.md", "utf8"));
const body = releaseNotes(changelog, version);
const output = process.env.GITHUB_OUTPUT;
if (output) {
  const delimiter = `NOTES_${crypto.randomUUID()}`;
  fs.appendFileSync(output, `body<<${delimiter}\n${body}\n${delimiter}\nversion=${version}\n`);
}
console.log(
  `Validated ${tag}; ${changelog.releases.find((release) => release.version === version).entries.length} release entries.`,
);
