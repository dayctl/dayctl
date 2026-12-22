import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Transform, Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  assertOnlyVersionAndChecksumChanged,
  caskDiff,
  newCask,
  parseAssetDigest,
  repository,
  releaseChecksum,
  requirePublishedRelease,
  selectReleaseDmgs,
  updateCaskText,
  validateGeneratedCask,
  versionFromTag,
} from "./cask.mjs";

const maxMetadataBytes = 5 * 1024 * 1024;

async function request(url, token, accept = "application/vnd.github+json", timeout = 60_000) {
  const headers = { accept, "x-github-api-version": "2022-11-28" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`GitHub release request failed (${response.status}).`);
  return response;
}

async function fetchRelease(tag, token) {
  const url = `https://api.github.com/repos/${repository}/releases/tags/${encodeURIComponent(tag)}`;
  const text = await (await request(url, token)).text();
  if (text.length > maxMetadataBytes) throw new Error("Release metadata is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Release metadata is not valid JSON.");
  }
}

/** Downloads the asset, hashes it, and enforces GitHub's published size and digest. */
export async function checksumAsset(asset, token) {
  const expectedDigest = parseAssetDigest(asset);
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "dayctl-homebrew-"));
  const downloadedFile = join(temporaryDirectory, "release.dmg");
  const digest = createHash("sha256");
  let bytes = 0;

  try {
    const response = await request(
      `https://api.github.com/repos/${repository}/releases/assets/${asset.id}`,
      token,
      "application/octet-stream",
      10 * 60_000,
    );
    if (!response.body) throw new Error("Release asset download had no body.");

    const meter = new Transform({
      transform(chunk, encoding, callback) {
        bytes += chunk.length;
        if (bytes > asset.size) {
          callback(new Error("Downloaded release asset exceeds its published size."));
          return;
        }
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    await pipeline(
      Readable.fromWeb(response.body),
      meter,
      createWriteStream(downloadedFile, { flags: "wx" }),
    );
    if (bytes !== asset.size || bytes === 0)
      throw new Error("Downloaded release asset size does not match GitHub metadata.");
    await lstat(downloadedFile);
    const checksum = digest.digest("hex");
    if (expectedDigest && expectedDigest !== checksum)
      throw new Error("Downloaded release asset does not match GitHub's SHA-256 digest.");
    return checksum;
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

/** Computes the validated cask for a verified release. Writes only when `write` is true. */
export async function updateCask(tapDirectory, version, checksum, { write = true } = {}) {
  const tapRoot = await realpath(tapDirectory);
  const caskPath = join(tapRoot, "Casks/dayctl.rb");
  const metadata = await lstat(caskPath).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (metadata && (!metadata.isFile() || metadata.size === 0 || metadata.size > 64 * 1024)) {
    throw new Error("Homebrew cask file is invalid.");
  }

  const source = metadata && (await readFile(caskPath, "utf8"));
  const result = metadata
    ? updateCaskText(source, version, checksum)
    : { source: newCask(version, checksum), changed: true };
  if (!result.changed) {
    console.log(`Homebrew cask already matches ${version}; no update needed.`);
    return false;
  }
  if (metadata) assertOnlyVersionAndChecksumChanged(source, result.source);
  validateGeneratedCask(result.source, version, checksum);
  console.log(metadata ? caskDiff(source, result.source) : result.source);
  if (!write) return true;

  const temporaryPath = `${caskPath}.tmp`;
  await mkdir(dirname(caskPath), { recursive: true });
  try {
    await writeFile(temporaryPath, result.source, { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, caskPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
  return true;
}

export async function updateFromRelease({ tag, token, tapDirectory, dryRun = false }) {
  versionFromTag(tag);
  const release = await fetchRelease(tag, token);
  const version = requirePublishedRelease(release, tag);
  const entries = selectReleaseDmgs(release, version);
  const checksums = new Map();
  for (const { asset } of entries) {
    checksums.set(asset, await checksumAsset(asset, token));
    console.log(`Release ${tag}: ${asset.name} sha256 ${checksums.get(asset)}`);
  }
  const checksum = releaseChecksum(entries, (asset) => checksums.get(asset));
  const changed = await updateCask(tapDirectory, version, checksum, { write: !dryRun });
  return { version, checksum, changed };
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--dry-run") options.dryRun = true;
    else if (flag === "--tag" || flag === "--tap") options[flag.slice(2)] = argv[(index += 1)];
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return options;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const tag = options.tag ?? process.env.RELEASE_TAG;
  const tapDirectory = options.tap ?? process.env.TAP_DIRECTORY;
  if (!tag || !tapDirectory) throw new Error("Missing release tag or Homebrew tap checkout.");
  await updateFromRelease({
    tag,
    token: process.env.GITHUB_TOKEN,
    tapDirectory,
    dryRun: options.dryRun ?? process.env.DRY_RUN === "1",
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`Homebrew cask update failed: ${error.message}`);
    process.exitCode = 1;
  }
}
