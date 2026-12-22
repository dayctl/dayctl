import { createHash } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cargoTools } from "./environment.mjs";
import { tryLock } from "./lock.mjs";
import { run } from "./process.mjs";

const ENTRY = /^[0-9a-f]{16}$/;
const BUILD_SETTINGS = ["RUSTFLAGS", "CARGO_PROFILE_DEV_DEBUG", "MACOSX_DEPLOYMENT_TARGET"];

export function cacheEligible(profile) {
  return profile === "checks";
}

export function cacheRoot(env = process.env) {
  return env.DAYCTL_CACHE_DIR ?? path.join(os.homedir(), ".cache/dayctl/preflight");
}

export function fingerprintOf(parts) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

export async function toolchainFingerprint(env = process.env) {
  const outputs = await Promise.all(
    [
      ["rustc", ["-vV"]],
      ["xcodebuild", ["-version"]],
      ["xcrun", ["--sdk", "macosx", "--show-sdk-version"]],
    ].map(([command, args]) =>
      run(command, args, { env, inherit: false }).then(
        (result) => (result.code === 0 ? result.stdout.trim() : "absent"),
        () => "absent",
      ),
    ),
  );
  return fingerprintOf({
    platform: os.platform(),
    arch: os.arch(),
    node: process.version,
    cargoTools,
    settings: BUILD_SETTINGS.map((name) => env[name] ?? ""),
    outputs,
  });
}

export async function licenseToolsFingerprint(env = process.env) {
  const outputs = await Promise.all(
    [
      ["rustc", ["-vV"]],
      ["cargo", ["--version"]],
    ].map(([command, args]) =>
      run(command, args, { env, inherit: false }).then(
        (result) => (result.code === 0 ? result.stdout.trim() : "absent"),
        () => "absent",
      ),
    ),
  );
  return licenseToolsFingerprintOf({
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    outputs,
  });
}

export function licenseToolsFingerprintOf({ platform, arch, release, outputs }) {
  return fingerprintOf({
    platform,
    arch,
    release,
    cargoTools,
    features: { "cargo-about": ["cli"] },
    outputs,
  });
}

export async function withPreflightCache(profile, callback, { root, fingerprint } = {}) {
  if (!cacheEligible(profile)) return callback(null);
  const directory = root ?? cacheRoot();
  await mkdir(directory, { recursive: true });
  const release = await tryLock(path.join(directory, "lock"));
  if (!release) {
    console.log("Preflight cache is in use; running with an empty temporary cache.");
    return callback(null);
  }
  try {
    const current = fingerprint ?? (await toolchainFingerprint());
    for (const entry of await readdir(directory))
      if (ENTRY.test(entry) && entry !== current)
        await rm(path.join(directory, entry), { recursive: true, force: true });
    const cache = path.join(directory, current);
    await mkdir(cache, { recursive: true });
    return await callback(cache);
  } finally {
    await release();
  }
}
