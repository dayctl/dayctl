import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { appendFile, lstat, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assertMacOSUpdaterPlatforms, assertReleaseMetadata } from "./updaterMetadata.mjs";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";
import { verifyBundle } from "../ci/artifacts.mjs";
import { validateLicenseArchiveListing, validateLicenseArchiveTypes } from "./licenseArchive.mjs";
import { validateResourceDirectory } from "../licenses/resources.mjs";

const {
  GITHUB_TOKEN,
  GITHUB_REPOSITORY,
  GITHUB_API_URL = "https://api.github.com",
  RELEASE_ID,
  RELEASE_TAG,
  EXPECTED_NOTES,
  EXPECTED_VERSION,
} = process.env;

if (
  !GITHUB_TOKEN ||
  !GITHUB_REPOSITORY ||
  !RELEASE_ID ||
  !RELEASE_TAG ||
  !EXPECTED_NOTES ||
  !EXPECTED_VERSION
) {
  throw new Error("Missing release verification input.");
}

const releaseId = Number(RELEASE_ID);

if (!/^[1-9]\d*$/.test(RELEASE_ID) || !Number.isSafeInteger(releaseId)) {
  throw new Error("Invalid release ID.");
}

const api = GITHUB_API_URL.replace(/\/$/, "");
const repositoryApi = `${api}/repos/${GITHUB_REPOSITORY}`;

async function request(path, accept = "application/vnd.github+json") {
  const response = await fetch(`${repositoryApi}${path}`, {
    headers: {
      authorization: `Bearer ${GITHUB_TOKEN}`,
      accept,
      "x-github-api-version": "2022-11-28",
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`GitHub release verification failed (${response.status}): ${path}`);
  }

  return response;
}

function requireAsset(release, name) {
  const matches = release.assets?.filter((item) => item.name === name) ?? [];
  const [asset] = matches;

  if (
    matches.length !== 1 ||
    !Number.isSafeInteger(asset.id) ||
    asset.id <= 0 ||
    asset.state !== "uploaded" ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    !/^sha256:[0-9a-f]{64}$/.test(asset.digest ?? "")
  ) {
    throw new Error(`Draft release is missing a valid asset: ${name}`);
  }

  return asset;
}

async function downloadAsset(asset, directory, filename) {
  if (asset.size > 2 * 1024 * 1024 * 1024)
    throw new Error("Release asset exceeds safe verification size.");
  const destination = join(directory, filename);
  let bytes = 0;
  const response = await request(`/releases/assets/${asset.id}`, "application/octet-stream");
  if (!response.body) throw new Error("Release asset download had no body.");
  const hash = createHash("sha256");
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      hash.update(chunk);
      if (bytes > asset.size) {
        callback(new Error("Release asset exceeds published size."));
        return;
      }
      callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    meter,
    createWriteStream(destination, { flags: "wx" }),
  );
  if (bytes !== asset.size) throw new Error("Release asset size does not match metadata.");
  const digest = `sha256:${hash.digest("hex")}`;
  if (digest !== asset.digest) throw new Error(`Release asset digest mismatch: ${asset.name}`);
  console.log(`Verified ${asset.name}: ${asset.size} bytes, ${digest}`);
  return destination;
}

async function verifyUpdaterArchive(asset, signature) {
  const directory = await mkdtemp(join(tmpdir(), "dayctl-release-verify-"));
  try {
    const archive = await downloadAsset(asset, directory, "updater.tar.gz");
    const config = JSON.parse(await readFile("src-tauri/tauri.macos.conf.json", "utf8"));
    verifyUpdaterSignature({
      archive: await readFile(archive),
      signature,
      publicKey: config.plugins.updater.pubkey,
    });
    const listing = execFileSync("tar", ["-tzf", archive], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    validateLicenseArchiveListing(listing);
    const typeListing = execFileSync("tar", ["-tvzf", archive], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    validateLicenseArchiveTypes(typeListing);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function verifyDmg(asset) {
  const directory = await mkdtemp(join(tmpdir(), "dayctl-dmg-verify-"));
  const mount = join(directory, "mount");
  let mounted = false;

  try {
    await mkdir(mount);
    const dmg = await downloadAsset(asset, directory, "release.dmg");
    execFileSync("hdiutil", ["attach", "-readonly", "-nobrowse", "-mountpoint", mount, dmg]);
    mounted = true;
    const app = join(mount, "dayctl.app");
    if (!(await lstat(app)).isDirectory()) throw new Error("Release DMG is missing dayctl.app.");
    await validateResourceDirectory(join(app, "Contents/Resources/licenses"));
    return await verifyBundle(app, EXPECTED_VERSION);
  } finally {
    try {
      if (mounted) execFileSync("hdiutil", ["detach", mount, "-quiet"]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}

const releaseResponse = await request(`/releases/${releaseId}`);
const release = await releaseResponse.json();

if (release.id !== releaseId || release.draft !== true || release.tag_name !== RELEASE_TAG) {
  throw new Error("Unexpected draft release identity.");
}

const archiveName = `dayctl_${EXPECTED_VERSION}_universal.app.tar.gz`;

const requiredAssets = [
  `dayctl_${EXPECTED_VERSION}_universal.dmg`,
  archiveName,
  `${archiveName}.sig`,
  "latest.json",
];

for (const name of requiredAssets) {
  requireAsset(release, name);
  console.log(`Verified uploaded asset: ${name}`);
}

const metadataAsset = requireAsset(release, "latest.json");

const metadataResponse = await request(
  `/releases/assets/${metadataAsset.id}`,
  "application/octet-stream",
);

const metadata = await metadataResponse.json();

assertReleaseMetadata({
  release,
  metadata,
  tag: RELEASE_TAG,
  version: EXPECTED_VERSION,
  notes: EXPECTED_NOTES,
});

const signatureAsset = requireAsset(release, `${archiveName}.sig`);

const signatureResponse = await request(
  `/releases/assets/${signatureAsset.id}`,
  "application/octet-stream",
);

const signature = await signatureResponse.text();

const archiveAsset = requireAsset(release, archiveName);
const dmgAsset = requireAsset(release, `dayctl_${EXPECTED_VERSION}_universal.dmg`);

await verifyUpdaterArchive(archiveAsset, signature);
const architectures = await verifyDmg(dmgAsset);

assertMacOSUpdaterPlatforms({
  metadata,
  repository: GITHUB_REPOSITORY,
  tag: RELEASE_TAG,
  archiveName,
  archiveAssetId: archiveAsset.id,
  signature,
  apiUrl: GITHUB_API_URL,
});

const summary = `Verified draft release ${RELEASE_TAG} (${releaseId}): ${architectures}, updater signature, code signature, licenses.`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY)
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
