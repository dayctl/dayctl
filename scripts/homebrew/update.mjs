import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { lstat, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Transform, Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { requirePublishedRelease, selectUniversalDmg, updateCaskText } from "./cask.mjs";

const repository = "yllwey/yellowey";
async function request(url, token, accept = "application/vnd.github+json") {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept,
      "x-github-api-version": "2022-11-28",
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`GitHub release request failed (${response.status}).`);
  return response;
}

export async function checksumAsset(asset, token) {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "yellowey-homebrew-"));
  const downloadedFile = join(temporaryDirectory, "release.dmg");
  const digest = createHash("sha256");
  let bytes = 0;

  try {
    const response = await request(
      `https://api.github.com/repos/${repository}/releases/assets/${asset.id}`,
      token,
      "application/octet-stream",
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
    if (bytes !== asset.size)
      throw new Error("Downloaded release asset size does not match GitHub metadata.");
    await lstat(downloadedFile);
    return digest.digest("hex");
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

async function updateCask(tapDirectory, version, checksum) {
  const tapRoot = await realpath(tapDirectory);
  const caskPath = join(tapRoot, "Casks/yellowey.rb");
  const metadata = await lstat(caskPath);
  if (!metadata.isFile() || metadata.size === 0 || metadata.size > 64 * 1024) {
    throw new Error("Homebrew cask file is missing or invalid.");
  }

  const source = await readFile(caskPath, "utf8");
  const result = updateCaskText(source, version, checksum);
  if (!result.changed) {
    console.log(`Homebrew cask already matches ${version}; no update needed.`);
    return false;
  }

  const temporaryPath = `${caskPath}.tmp`;
  try {
    await writeFile(temporaryPath, result.source, { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, caskPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
  return true;
}

async function main() {
  const { RELEASE_TAG, GITHUB_TOKEN, TAP_DIRECTORY } = process.env;
  if (!RELEASE_TAG || !GITHUB_TOKEN || !TAP_DIRECTORY) {
    throw new Error("Missing release tag, repository token, or Homebrew tap checkout.");
  }

  const releaseUrl = `https://api.github.com/repos/${repository}/releases/tags/${encodeURIComponent(RELEASE_TAG)}`;
  const release = await (await request(releaseUrl, GITHUB_TOKEN)).json();
  const version = requirePublishedRelease(release, RELEASE_TAG);
  const asset = selectUniversalDmg(release, version);
  const checksum = await checksumAsset(asset, GITHUB_TOKEN);
  await updateCask(TAP_DIRECTORY, version, checksum);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`Homebrew cask update failed: ${error.message}`);
    process.exitCode = 1;
  }
}

export { updateCask };
