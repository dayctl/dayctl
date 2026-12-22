import { isDeepStrictEqual } from "node:util";
import { MACOS_TARGETS } from "../release/macosArtifacts.mjs";
import { compareVersions, parseStableVersion, repository } from "./caskRelease.mjs";

export * from "./caskRelease.mjs";

const checksumPattern = /^[a-f0-9]{64}$/;
const [arm, intel] = MACOS_TARGETS;
const download = `https://github.com/${repository}/releases/download/v#{version}/dayctl_#{version}`;
const universalUrl = `  url "${download}_universal.dmg"`;
const splitUrl = `  url "${download}_#{arch}.dmg"`;
const archLine = `  arch arm: "${arm.suffix}", intel: "${intel.suffix}"`;
const managedLines = [/^ {2}arch /, /^ {2}version "/, /^ {2}sha256 /, /^ +intel: /, /^ {2}url "/];

export function validateSha256(value) {
  if (typeof value !== "string" || !checksumPattern.test(value)) {
    throw new Error("Invalid SHA-256 checksum.");
  }
  return value;
}

function checksumLines(checksum) {
  if (typeof checksum === "string") return `  sha256 "${validateSha256(checksum)}"`;
  return `  sha256 arm:   "${validateSha256(checksum?.arm64)}",\n         intel: "${validateSha256(checksum?.x86_64)}"`;
}

function matches(source, expression) {
  return [...source.matchAll(expression)];
}

function single(source, expression, property) {
  const found = matches(source, expression);
  if (found.length !== 1) throw new Error(`Unexpected dayctl cask structure: ${property}.`);
  return found[0];
}

export function readCaskVersionAndChecksum(source) {
  if (typeof source !== "string") throw new Error("Unexpected dayctl cask structure.");
  single(source, /^cask "dayctl" do$/gm, "name");
  single(source, /^ {2}auto_updates true$/gm, "auto_updates");
  single(source, /^ {2}app "dayctl\.app"$/gm, "app");
  const split = matches(source, /^ {2}arch /gm).length > 0;
  const url = single(source, /^ {2}url .*$/gm, "url")[0];
  if (url !== (split ? splitUrl : universalUrl))
    throw new Error("Unexpected dayctl cask structure: url.");
  if (split && single(source, /^ {2}arch .*$/gm, "arch")[0] !== archLine)
    throw new Error("Unexpected dayctl cask structure: arch.");

  const versionLine = single(source, /^ {2}version "([^"]+)"$/gm, "version");
  const version = parseStableVersion(versionLine[1]);
  single(source, /^ {2}sha256 /gm, "sha256");
  const checksumLine = single(
    source,
    split ? /^ {2}sha256 arm: {3}"([^"]+)",\n {9}intel: "([^"]+)"$/gm : /^ {2}sha256 "([^"]+)"$/gm,
    "sha256",
  );
  const sha256 = split
    ? { arm64: validateSha256(checksumLine[1]), x86_64: validateSha256(checksumLine[2]) }
    : validateSha256(checksumLine[1]);
  return { version, sha256, split, versionLine, checksumLine };
}

export function updateCaskText(source, version, checksum) {
  const nextVersion = parseStableVersion(version);
  const nextLines = checksumLines(checksum);
  const current = readCaskVersionAndChecksum(source);
  const comparison = compareVersions(nextVersion, current.version);
  const split = typeof checksum !== "string";

  if (comparison < 0) {
    throw new Error(`Refusing Homebrew downgrade from ${current.version} to ${nextVersion}.`);
  }
  if (comparison === 0) {
    if (!isDeepStrictEqual(checksum, current.sha256)) {
      throw new Error(`Published release ${nextVersion} has a different checksum from the cask.`);
    }
    return { source, changed: false };
  }
  if (current.split && !split)
    throw new Error("Refusing to replace architecture-specific downloads with a universal DMG.");

  let updated = source
    .replace(current.versionLine[0], () => `  version "${nextVersion}"`)
    .replace(current.checksumLine[0], () => nextLines);
  if (split && !current.split)
    updated = updated
      .replace(universalUrl, () => splitUrl)
      .replace(/^ {2}version /m, () => `${archLine}\n\n  version `);
  return { source: updated, changed: true };
}

export function parseAssetDigest(asset) {
  if (asset.digest === undefined || asset.digest === null) return null;
  const match = /^sha256:([a-f0-9]{64})$/.exec(asset.digest);
  if (!match) throw new Error("Release asset has a malformed digest.");
  return match[1];
}

export function newCask(version, checksum) {
  const split = typeof checksum !== "string";
  return `cask "dayctl" do
${split ? `${archLine}\n\n` : ""}  version "${parseStableVersion(version)}"
${checksumLines(checksum)}

${split ? splitUrl : universalUrl}
  name "dayctl"
  desc "Keyboard-first calendar and personal productivity workspace"
  homepage "https://github.com/${repository}"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on :macos

  app "dayctl.app"
end
`;
}

const unmanaged = (source) =>
  source
    .split("\n")
    .filter((line) => !managedLines.some((pattern) => pattern.test(line)))
    .join("\n")
    .replace(/\n{2,}/g, "\n\n")
    .replace(/(do\n)\n/, "$1");

export function assertOnlyVersionAndChecksumChanged(before, after) {
  if (unmanaged(before) !== unmanaged(after))
    throw new Error("Generated cask changed unexpectedly.");
}

export function validateGeneratedCask(source, version, checksum) {
  const cask = readCaskVersionAndChecksum(source);
  if (cask.version !== parseStableVersion(version) || !isDeepStrictEqual(cask.sha256, checksum)) {
    throw new Error("Generated cask does not match the verified release.");
  }
  return cask;
}

export function caskDiff(before, after) {
  const a = before.split("\n");
  const b = after.split("\n");
  return [
    ...a.filter((line) => line && !b.includes(line)).map((line) => `-${line}`),
    ...b.filter((line) => line && !a.includes(line)).map((line) => `+${line}`),
  ].join("\n");
}
