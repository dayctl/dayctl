const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const checksumPattern = /^[a-f0-9]{64}$/;
const dmgName = (version) => `yellowey_${version}_universal.dmg`;

export function parseStableVersion(value) {
  if (typeof value !== "string" || !versionPattern.test(value)) {
    throw new Error("Invalid stable release version.");
  }
  return value;
}

export function versionFromTag(tag) {
  if (typeof tag !== "string" || !tag.startsWith("v")) {
    throw new Error("Release tag must use the vMAJOR.MINOR.PATCH form.");
  }
  return parseStableVersion(tag.slice(1));
}

function versionParts(version) {
  return parseStableVersion(version).split(".").map(BigInt);
}

export function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

export function requirePublishedRelease(release, tag) {
  const version = versionFromTag(tag);
  if (
    !release ||
    typeof release !== "object" ||
    release.tag_name !== tag ||
    release.draft !== false ||
    release.prerelease !== false ||
    !Number.isSafeInteger(release.id) ||
    release.id <= 0
  ) {
    throw new Error("Release is not the expected published stable release.");
  }
  return version;
}

export function selectUniversalDmg(release, version) {
  const name = dmgName(parseStableVersion(version));
  const matches = Array.isArray(release?.assets)
    ? release.assets.filter((asset) => asset?.name === name)
    : [];

  if (matches.length !== 1) throw new Error(`Expected exactly one ${name} release asset.`);
  const [asset] = matches;
  if (
    !Number.isSafeInteger(asset.id) ||
    asset.id <= 0 ||
    asset.state !== "uploaded" ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > 2 * 1024 * 1024 * 1024
  ) {
    throw new Error(`Invalid release asset: ${name}`);
  }
  return asset;
}

export function validateSha256(value) {
  if (typeof value !== "string" || !checksumPattern.test(value)) {
    throw new Error("Invalid SHA-256 checksum.");
  }
  return value;
}

function propertyLine(source, expression, property) {
  const matches = [...source.matchAll(expression)];
  if (matches.length !== 1) throw new Error(`Unexpected Yellowey cask structure: ${property}.`);
  return matches[0];
}

export function readCaskVersionAndChecksum(source) {
  if (
    typeof source !== "string" ||
    [...source.matchAll(/^cask "yellowey" do$/gm)].length !== 1 ||
    [...source.matchAll(/^\x20{2}auto_updates true$/gm)].length !== 1 ||
    [...source.matchAll(/^\x20{2}app "yellowey\.app"$/gm)].length !== 1 ||
    [
      ...source.matchAll(
        /^\x20{2}url "https:\/\/github\.com\/yllwey\/yellowey\/releases\/download\/v#\{version\}\/yellowey_#\{version\}_universal\.dmg"$/gm,
      ),
    ].length !== 1
  ) {
    throw new Error("Unexpected Yellowey cask structure.");
  }

  const versionLine = propertyLine(source, /^\x20{2}version "([^"]+)"$/gm, "version");
  const checksumLine = propertyLine(source, /^\x20{2}sha256 "([^"]+)"$/gm, "sha256");
  const version = parseStableVersion(versionLine[1]);
  const sha256 = validateSha256(checksumLine[1]);
  return { version, sha256, versionLine, checksumLine };
}

export function updateCaskText(source, version, checksum) {
  const nextVersion = parseStableVersion(version);
  const nextChecksum = validateSha256(checksum);
  const current = readCaskVersionAndChecksum(source);
  const comparison = compareVersions(nextVersion, current.version);

  if (comparison < 0) {
    throw new Error(`Refusing Homebrew downgrade from ${current.version} to ${nextVersion}.`);
  }
  if (comparison === 0) {
    if (nextChecksum !== current.sha256) {
      throw new Error(`Published release ${nextVersion} has a different checksum from the cask.`);
    }
    return { source, changed: false };
  }

  const updated = source
    .replace(current.versionLine[0], `  version "${nextVersion}"`)
    .replace(current.checksumLine[0], `  sha256 "${nextChecksum}"`);
  return { source: updated, changed: true };
}
