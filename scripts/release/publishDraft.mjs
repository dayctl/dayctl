import { appendFile, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { githubReleases } from "./githubReleases.mjs";
import {
  macOSArtifacts,
  releaseAssetNames,
  updaterBridge,
  UPDATER_METADATA,
} from "./macosArtifacts.mjs";
import { assertProvenance, runIdentity } from "./provenance.mjs";
import { createSplitUpdaterMetadata } from "./splitUpdaterMetadata.mjs";

export async function stageRelease({ artifacts, bridge, output, version, notes, identity }) {
  await mkdir(output, { recursive: true });
  const signatures = {};
  const copy = (source, name) => copyFile(join(source, name), join(output, name));

  for (const artifact of macOSArtifacts(version)) {
    const source = join(artifacts, `release-${artifact.suffix}`);
    const files = [artifact.dmg, artifact.archive, artifact.signature];
    await assertProvenance(source, { identity, target: artifact, files });
    for (const name of files) await copy(source, name);
    signatures[artifact.arch] = await readFile(join(source, artifact.signature), "utf8");
  }

  const universal = updaterBridge(version);
  await copy(bridge, universal.archive);
  await copy(bridge, universal.signature);
  signatures.universal = await readFile(join(bridge, universal.signature), "utf8");

  const metadata = createSplitUpdaterMetadata({
    repository: identity.repository,
    tag: identity.tag,
    version,
    notes,
    signatures,
  });
  await writeFile(join(output, UPDATER_METADATA), `${JSON.stringify(metadata, null, 2)}\n`);
}

export async function publishDraft({
  client,
  output,
  version,
  notes,
  identity,
  beforeChange = async () => {},
}) {
  const { tag, sha } = identity;
  if ((await client.tagCommit(tag)) !== sha)
    throw new Error("Release tag no longer resolves to the built commit.");
  const existing = await client.findByTag(tag);
  if (existing && existing.draft !== true)
    throw new Error(`Release ${tag} is already published; published releases are immutable.`);
  await beforeChange();
  const release = existing
    ? await client.updateBody(existing.id, notes)
    : await client.createDraft({ tag, sha, body: notes });
  if (existing && release.draft !== true)
    throw new Error(`Release ${tag} was published meanwhile; published releases are immutable.`);
  for (const asset of release.assets ?? []) {
    await beforeChange();
    await client.deleteAsset(asset.id);
  }
  for (const name of releaseAssetNames(version))
    await client.upload(release, name, join(output, name));
  return release.id;
}

const draftFacts = (release) =>
  JSON.stringify([
    release.id,
    release.draft,
    release.prerelease,
    release.tag_name,
    release.body,
    release.assets.map(({ id, name, size, digest }) => `${name} ${id} ${size} ${digest}`).sort(),
  ]);

export async function publishVerifiedDraft({ client, verified, tag, sha, beforeChange }) {
  if ((await client.tagCommit(tag)) !== sha)
    throw new Error("Release tag no longer resolves to the built commit.");
  const [current] = await Promise.all([client.get(verified.id), beforeChange()]);
  if (current.draft !== true)
    throw new Error(`Release ${tag} is already published; published releases are immutable.`);
  if (current.prerelease !== false || draftFacts(current) !== draftFacts(verified))
    throw new Error("The draft changed after verification; run the command again.");
  const published = await client.publish(current.id);
  if (published.draft !== false) throw new Error("GitHub did not publish the release.");
  return published;
}

async function main() {
  const env = process.env;
  const identity = runIdentity();
  const input = {
    output: resolve(env.OUTPUT_DIRECTORY),
    version: env.EXPECTED_VERSION,
    notes: env.EXPECTED_NOTES,
    identity,
  };
  await stageRelease({
    ...input,
    artifacts: resolve(env.ARTIFACTS_DIRECTORY),
    bridge: resolve(env.BRIDGE_DIRECTORY),
  });
  const client = githubReleases({
    repository: identity.repository,
    token: env.GITHUB_TOKEN,
    apiUrl: env.GITHUB_API_URL,
  });
  const releaseId = await publishDraft({ ...input, client });
  if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `release-id=${releaseId}\n`);
  console.log(`Uploaded draft ${identity.tag} (${releaseId}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
