import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { run } from "./process.mjs";

const REPOSITORIES = {
  "cargo-deny": "EmbarkStudios/cargo-deny",
  "cargo-about": "EmbarkStudios/cargo-about",
};

const TARGETS = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};

export function releaseTarget(platform = os.platform(), arch = os.arch()) {
  return TARGETS[`${platform}-${arch}`] ?? null;
}

export function assetUrls(name, version, target) {
  const repository = REPOSITORIES[name];
  if (!repository) return null;
  const archive = `${name}-${version}-${target}.tar.gz`;
  const base = `https://github.com/${repository}/releases/download/${version}/${archive}`;
  return { archive, url: base, checksum: `${base}.sha256` };
}

async function fetchBytes(url, fetchImpl) {
  const response = await fetchImpl(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`${url} returned ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

export function expectedDigest(text) {
  const match = /\b([0-9a-f]{64})\b/.exec(text);
  if (!match) throw new Error("Upstream checksum file did not contain a SHA-256 digest.");
  return match[1];
}

export async function installPrebuilt(
  name,
  version,
  destination,
  { fetchImpl = fetch, exec = run, target = releaseTarget() } = {},
) {
  if (!target) throw new Error(`No published ${name} build for this platform.`);
  const asset = assetUrls(name, version, target);
  if (!asset) throw new Error(`No known upstream repository for ${name}.`);

  const [archive, checksum] = await Promise.all([
    fetchBytes(asset.url, fetchImpl),
    fetchBytes(asset.checksum, fetchImpl).then((bytes) => bytes.toString("utf8")),
  ]);
  const actual = createHash("sha256").update(archive).digest("hex");
  const expected = expectedDigest(checksum);
  if (actual !== expected)
    throw new Error(`${asset.archive} failed integrity verification (${actual} != ${expected}).`);

  const temporary = await mkdtemp(path.join(os.tmpdir(), "dayctl-prebuilt-"));
  try {
    const tarball = path.join(temporary, asset.archive);
    await writeFile(tarball, archive);
    await mkdir(destination, { recursive: true });
    const extract = await exec(
      "tar",
      [
        "-xzf",
        tarball,
        "-C",
        destination,
        "--strip-components=1",
        `${name}-${version}-${target}/${name}`,
      ],
      { inherit: false },
    );
    if (extract.code !== 0) throw new Error(`Extracting ${asset.archive} failed.`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  return { target, sha256: actual, url: asset.url };
}
