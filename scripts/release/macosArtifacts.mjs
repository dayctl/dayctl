export const MACOS_TARGETS = Object.freeze([
  Object.freeze({
    arch: "arm64",
    target: "aarch64-apple-darwin",
    suffix: "aarch64",
    platform: "darwin-aarch64",
  }),
  Object.freeze({
    arch: "x86_64",
    target: "x86_64-apple-darwin",
    suffix: "x64",
    platform: "darwin-x86_64",
  }),
]);

export const UPDATER_BRIDGE = Object.freeze({ suffix: "universal", platform: "darwin-universal" });

export const UPDATER_METADATA = "latest.json";

function names(version, suffix) {
  const name = `dayctl_${version}_${suffix}`;
  const archive = `${name}.app.tar.gz`;
  return { dmg: `${name}.dmg`, archive, signature: `${archive}.sig` };
}

function requireStable(version) {
  if (typeof version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("Invalid stable release version.");
  }
}

export function macOSArtifacts(version) {
  requireStable(version);
  return MACOS_TARGETS.map((target) => ({ ...target, ...names(version, target.suffix) }));
}

export function updaterBridge(version) {
  requireStable(version);
  const { archive, signature } = names(version, UPDATER_BRIDGE.suffix);
  return { ...UPDATER_BRIDGE, archive, signature };
}

export const updaterArtifacts = (version) => [
  ...macOSArtifacts(version),
  { ...updaterBridge(version), arch: "universal" },
];

export const builtAssetNames = (version) => [
  ...macOSArtifacts(version).map((item) => item.dmg),
  ...updaterArtifacts(version).map((item) => item.archive),
];

export const signedAssetNames = (version) => [
  ...updaterArtifacts(version).map((item) => item.signature),
  UPDATER_METADATA,
];

export const releaseAssetNames = (version) => [
  ...builtAssetNames(version),
  ...signedAssetNames(version),
];
