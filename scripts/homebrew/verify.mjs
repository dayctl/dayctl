import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  parseAssetDigest,
  readCaskVersionAndChecksum,
  repository,
  releaseChecksum,
  requirePublishedRelease,
  selectReleaseDmgs,
  tapRepository,
} from "./cask.mjs";

async function get(url, token, accept = "application/vnd.github+json") {
  const headers = { accept, ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${new URL(url).host}`);
  return response;
}

/** A GitHub release is not a Homebrew distribution until the remote cask serves its version and digest. */
export async function verifyRemoteCask(tag, token) {
  const release = await (
    await get(
      `https://api.github.com/repos/${repository}/releases/tags/${encodeURIComponent(tag)}`,
      token,
    )
  ).json();
  const version = requirePublishedRelease(release, tag);
  const digest = releaseChecksum(selectReleaseDmgs(release, version), (asset) => {
    const value = parseAssetDigest(asset);
    if (!value) throw new Error("GitHub published no digest for the DMG; compare manually.");
    return value;
  });
  const source = await (
    await get(
      `https://api.github.com/repos/${tapRepository}/contents/Casks/dayctl.rb?ref=main`,
      token,
      "application/vnd.github.raw+json",
    )
  ).text();
  const cask = readCaskVersionAndChecksum(source);
  if (cask.version !== version || !isDeepStrictEqual(cask.sha256, digest)) {
    throw new Error(
      `Remote cask serves ${cask.version} (${JSON.stringify(cask.sha256)}); expected ${version} (${JSON.stringify(digest)}).`,
    );
  }
  return { version, sha256: digest };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await verifyRemoteCask(process.argv[2] ?? "", process.env.GITHUB_TOKEN);
    console.log(
      `Remote cask serves ${result.version} with sha256 ${JSON.stringify(result.sha256)}.`,
    );
  } catch (error) {
    console.error(`Homebrew verification failed: ${error.message}`);
    process.exitCode = 1;
  }
}
