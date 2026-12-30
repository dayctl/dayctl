import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseChecksums, requireChecksums } from "./checksums.mjs";
import {
  currentRelease,
  output,
  remoteTagCommit,
  reportFailure,
  requireDraft,
  requireSuccessfulCi,
  run,
  updaterPublicKey,
} from "./common.mjs";
import { inspectArchive } from "./inspectArchive.mjs";
import {
  MACOS_TARGETS,
  signedAssetNames,
  updaterArtifacts,
  UPDATER_METADATA,
} from "./macosArtifacts.mjs";
import { createSplitUpdaterMetadata } from "./splitUpdaterMetadata.mjs";
import { verifySignatures } from "./verify-release.mjs";

const tauri = fileURLToPath(
  new URL("../../node_modules/@tauri-apps/cli/tauri.js", import.meta.url),
);

function taggedRelease(tag) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) throw new Error("The release tag is invalid.");
  const release = currentRelease(tag);
  if (release.tag !== tag) throw new Error(`${tag} does not contain version ${tag.slice(1)}.`);
  return release;
}

export function fetchBuild({ tag, checksums, directory }) {
  const { version } = taggedRelease(tag);
  const commit = output("git", ["rev-parse", `${tag}^{commit}`]);
  if (remoteTagCommit(tag) !== commit) throw new Error(`${tag} has moved.`);
  run("git", ["merge-base", "--is-ancestor", commit, "origin/main"]);
  requireSuccessfulCi(commit);
  requireDraft(tag);

  mkdirSync(directory, { recursive: true });
  const names = [...parseChecksums(checksums, version).keys()];
  const patterns = names.flatMap((name) => ["--pattern", name]);
  run("gh", ["release", "download", tag, "--dir", directory, ...patterns]);
  requireChecksums(directory, version, checksums);
  for (const { arch, archive } of updaterArtifacts(version)) {
    const expected = arch === "universal" ? MACOS_TARGETS.map((target) => target.arch) : [arch];
    inspectArchive(readFileSync(join(directory, archive)), version, expected);
  }
}

export async function signBuild({ tag, checksums, directory, env = process.env }) {
  const release = taggedRelease(tag);
  const { version } = release;
  requireChecksums(directory, version, checksums);
  const signatures = {};
  for (const { arch, archive, signature } of updaterArtifacts(version)) {
    const args = [tauri, "signer", "sign", "--app-version", version, join(directory, archive)];
    const stdio = ["ignore", "ignore", "pipe"];
    const result = spawnSync(process.execPath, args, { env, encoding: "utf8", stdio });
    if (result.status !== 0)
      throw new Error(`Updater signing failed: ${result.stderr?.trim().split("\n").at(-1)}`);
    signatures[arch] = readFileSync(join(directory, signature), "utf8");
  }
  const metadata = createSplitUpdaterMetadata({ ...release, signatures });
  writeFileSync(join(directory, UPDATER_METADATA), `${JSON.stringify(metadata, null, 2)}\n`);
  await verifySignatures(directory, { ...release, publicKey: updaterPublicKey(tag) });
}

export async function uploadSignatures({ tag, checksums, directory }) {
  const release = taggedRelease(tag);
  requireChecksums(directory, release.version, checksums);
  await verifySignatures(directory, { ...release, publicKey: updaterPublicKey(tag) });
  requireDraft(tag);
  for (const name of signedAssetNames(release.version))
    run("gh", ["release", "upload", tag, "--clobber", join(directory, name)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const step = { fetch: fetchBuild, sign: signBuild, upload: uploadSignatures }[process.argv[2]];
  const { RELEASE_TAG: tag, CHECKSUMS: checksums, RELEASE_DIRECTORY: directory } = process.env;
  try {
    await step({ tag, checksums, directory });
  } catch (error) {
    reportFailure(error);
  }
}
