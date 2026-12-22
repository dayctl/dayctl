import { macOSArtifacts, MACOS_TARGETS } from "../release/macosArtifacts.mjs";

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const repository = "dayctl/dayctl";
export const tapRepository = "dayctl/homebrew-tap";
const universalDmg = (version) => `dayctl_${version}_universal.dmg`;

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

function selectDmg(release, version, name) {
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
  const expected = `https://github.com/${repository}/releases/download/v${version}/${name}`;
  if (asset.browser_download_url !== expected) {
    throw new Error(`Unexpected download location for ${name}.`);
  }
  return asset;
}

export function selectUniversalDmg(release, version) {
  return selectDmg(release, version, universalDmg(parseStableVersion(version)));
}

export function selectReleaseDmgs(release, version) {
  const artifacts = macOSArtifacts(version);
  const names = new Set((release?.assets ?? []).map((asset) => asset?.name));
  if (!artifacts.some((item) => names.has(item.dmg)))
    return [{ arch: null, asset: selectUniversalDmg(release, version) }];
  if (names.has(universalDmg(version)))
    throw new Error("Release mixes universal and architecture-specific DMGs.");
  return artifacts.map(({ arch, dmg }) => ({ arch, asset: selectDmg(release, version, dmg) }));
}

export function releaseChecksum(entries, checksumOf) {
  if (entries.length === 1 && entries[0].arch === null) return checksumOf(entries[0].asset);
  return Object.fromEntries(
    MACOS_TARGETS.map(({ arch }) => [
      arch,
      checksumOf(entries.find((entry) => entry.arch === arch).asset),
    ]),
  );
}
