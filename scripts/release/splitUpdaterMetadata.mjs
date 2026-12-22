import { macOSArtifacts, updaterBridge } from "./macosArtifacts.mjs";

export function createSplitUpdaterMetadata({ repository, tag, version, notes, signatures }) {
  const artifacts = [...macOSArtifacts(version), { ...updaterBridge(version), arch: "universal" }];

  if (tag !== `v${version}`) {
    throw new Error("Release tag does not match version.");
  }

  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    throw new Error("Invalid release repository.");
  }

  if (typeof notes !== "string" || !notes.trim()) {
    throw new Error("Release notes are missing.");
  }

  const platforms = {};
  const usedSignatures = new Set();

  for (const artifact of artifacts) {
    const signature = signatures?.[artifact.arch]?.trim?.();

    if (!signature) {
      throw new Error(`Missing signature for ${artifact.arch}.`);
    }

    if (usedSignatures.has(signature)) {
      throw new Error("Updater signatures must be architecture-specific.");
    }

    usedSignatures.add(signature);

    const entry = {
      url: `https://github.com/${repository}/releases/download/${tag}/${artifact.archive}`,
      signature,
    };

    platforms[artifact.platform] = entry;
    if (artifact.arch !== "universal") platforms[`${artifact.platform}-app`] = { ...entry };
  }

  return { version, notes, platforms };
}

export function assertSplitUpdaterPlatforms({ metadata, ...input }) {
  const expected = createSplitUpdaterMetadata(input);

  if (metadata?.version !== expected.version || metadata?.notes?.trim() !== expected.notes.trim()) {
    throw new Error("Updater metadata version or notes mismatch.");
  }

  const actualKeys = Object.keys(metadata.platforms ?? {}).sort();
  const expectedKeys = Object.keys(expected.platforms).sort();

  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  ) {
    throw new Error("Unexpected updater platforms.");
  }

  for (const [platform, expectedEntry] of Object.entries(expected.platforms)) {
    const actual = metadata.platforms[platform];

    if (actual?.url !== expectedEntry.url) {
      throw new Error(`Invalid updater URL for ${platform}.`);
    }

    if (actual?.signature?.trim() !== expectedEntry.signature) {
      throw new Error(`Invalid updater signature for ${platform}.`);
    }
  }
}
