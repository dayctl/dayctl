import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { releaseAssetNames, updaterArtifacts, UPDATER_METADATA } from "./macosArtifacts.mjs";
import { assertSplitUpdaterPlatforms } from "./splitUpdaterMetadata.mjs";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";
import { readBounded, verifyPackages } from "./verifyMacOSApp.mjs";

export async function verifySignatures(directory, { publicKey, ...release }) {
  const { repository, tag, version, notes } = release;
  const present = (await readdir(directory)).sort();
  if (present.join() !== releaseAssetNames(version).sort().join())
    throw new Error("The release has missing or unexpected files.");

  const read = (name) => readFile(join(directory, name), "utf8");
  const signatures = {};
  for (const artifact of updaterArtifacts(version)) {
    const signature = await read(artifact.signature);
    const archive = await readBounded(join(directory, artifact.archive));
    verifyUpdaterSignature({ archive, signature, publicKey });
    signatures[artifact.arch] = signature;
  }
  const metadata = JSON.parse(await read(UPDATER_METADATA));
  assertSplitUpdaterPlatforms({ metadata, repository, tag, version, notes, signatures });
}

export async function verifyRelease(directory, release) {
  await verifySignatures(directory, release);
  await verifyPackages(directory, release.version);
}
