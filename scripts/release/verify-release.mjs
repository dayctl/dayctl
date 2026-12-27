import { appendFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { githubReleases } from "./githubReleases.mjs";
import {
  macOSArtifacts,
  releaseAssetNames,
  updaterBridge,
  UPDATER_METADATA,
} from "./macosArtifacts.mjs";
import { fileFacts } from "./provenance.mjs";
import { assertSplitUpdaterPlatforms } from "./splitUpdaterMetadata.mjs";
import { assertReleaseMetadata } from "./updaterMetadata.mjs";
import {
  ALL_ARCHITECTURES,
  updaterPublicKey,
  verifyArchitecturePackages,
  verifyUpdater,
  withTemporaryDirectory,
} from "./verifyMacOSApp.mjs";

export function requireAssets(release, names) {
  const assets = release.assets ?? [];
  if (assets.length !== names.length)
    throw new Error("Draft release has missing or unexpected assets.");
  return names.map((name) => {
    const matches = assets.filter((item) => item.name === name);
    const [asset] = matches;
    if (
      matches.length !== 1 ||
      !Number.isSafeInteger(asset.id) ||
      asset.id <= 0 ||
      asset.state !== "uploaded" ||
      !Number.isSafeInteger(asset.size) ||
      asset.size <= 0 ||
      !/^sha256:[0-9a-f]{64}$/.test(asset.digest ?? "")
    )
      throw new Error(`Draft release is missing a valid asset: ${name}`);
    return asset;
  });
}

async function verifyContents(directory, { repository, tag, version, notes, publicKey }) {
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
  return metadata;
}

function requireGithubBuild(assets, version, files) {
  const required = macOSArtifacts(version).flatMap((item) => [
    item.dmg,
    item.archive,
    item.signature,
  ]);
  if (!files || required.some((name) => !files[name]))
    throw new Error("Draft verification requires the local files or those of its GitHub run.");
  if (assets.some((asset) => asset.uploader?.login !== "github-actions[bot]"))
    throw new Error("The draft holds files that GitHub Actions did not upload.");
}

export async function verifyDraft({
  client,
  releaseId,
  staged,
  githubFiles,
  publicKey,
  ...expected
}) {
  const { tag, version, notes } = expected;
  const release = await client.get(releaseId);
  if (release.id !== releaseId || release.draft !== true || release.tag_name !== tag)
    throw new Error("Unexpected draft release identity.");
  const names = releaseAssetNames(version);
  const assets = requireAssets(release, names);
  if (!staged) requireGithubBuild(assets, version, githubFiles);

  await withTemporaryDirectory(async (directory) => {
    for (const asset of assets) {
      const downloaded = await client.download(asset, join(directory, asset.name));
      const built = staged ? join(staged, asset.name) : githubFiles[asset.name];
      if (built && downloaded.sha256 !== (await fileFacts(built)).sha256)
        throw new Error(`Uploaded asset differs from the built file: ${asset.name}`);
      console.log(`Verified ${asset.name}: ${downloaded.size} bytes, sha256 ${downloaded.sha256}`);
    }
    const metadata = await verifyContents(directory, { ...expected, publicKey });
    assertReleaseMetadata({ release, metadata, tag, version, notes });
  });
  return release;
}

async function main() {
  const env = process.env;
  const releaseId = Number(env.RELEASE_ID);
  if (!Number.isSafeInteger(releaseId) || releaseId <= 0) throw new Error("Invalid release ID.");
  if (!env.RELEASE_TAG || !env.EXPECTED_NOTES || !env.EXPECTED_VERSION)
    throw new Error("Missing release verification input.");
  if (!env.STAGED_DIRECTORY) throw new Error("Missing staged release directory.");
  await verifyDraft({
    client: githubReleases({
      repository: env.GITHUB_REPOSITORY,
      token: env.GITHUB_TOKEN,
      apiUrl: env.GITHUB_API_URL,
    }),
    releaseId,
    repository: env.GITHUB_REPOSITORY,
    tag: env.RELEASE_TAG,
    version: env.EXPECTED_VERSION,
    notes: env.EXPECTED_NOTES,
    staged: resolve(env.STAGED_DIRECTORY),
    publicKey: await updaterPublicKey(),
  });
  const summary = `Verified draft release ${env.RELEASE_TAG} (${releaseId}): both architectures, updater bridge, signatures, licenses and metadata.`;
  console.log(summary);
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
