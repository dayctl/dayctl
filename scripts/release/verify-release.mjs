import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  macOSArtifacts,
  releaseAssetNames,
  updaterBridge,
  UPDATER_METADATA,
} from "./macosArtifacts.mjs";
import { assertSplitUpdaterPlatforms } from "./splitUpdaterMetadata.mjs";
import { ALL_ARCHITECTURES, verifyArchitecturePackages, verifyUpdater } from "./verifyMacOSApp.mjs";

export async function verifyRelease(directory, { repository, tag, version, notes, publicKey }) {
  const present = (await readdir(directory)).sort();
  if (present.join() !== releaseAssetNames(version).sort().join())
    throw new Error("The release has missing or unexpected files.");

  const read = (name) => readFile(join(directory, name), "utf8");
  const signatures = {};
  for (const artifact of macOSArtifacts(version)) {
    const result = await verifyArchitecturePackages(directory, artifact, version, publicKey);
    signatures[artifact.arch] = result.signature;
  }

  const bridge = updaterBridge(version);
  signatures.universal = await read(bridge.signature);
  await verifyUpdater(
    { archive: join(directory, bridge.archive), signature: signatures.universal, publicKey },
    version,
    ALL_ARCHITECTURES,
  );

  const metadata = JSON.parse(await read(UPDATER_METADATA));
  assertSplitUpdaterPlatforms({ metadata, repository, tag, version, notes, signatures });
}
