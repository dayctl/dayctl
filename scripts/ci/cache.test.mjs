import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cacheEligible,
  fingerprintOf,
  licenseToolsFingerprintOf,
  withPreflightCache,
} from "./cache.mjs";
import { cargoTools, cleanEnvironment } from "./environment.mjs";
import { tryLock } from "./lock.mjs";
import { ensureCargoTools } from "./tools.mjs";

const directories = [];
const OLD = "0".repeat(16);
const CURRENT = "1".repeat(16);

async function directory() {
  const created = await mkdtemp(path.join(os.tmpdir(), "dayctl-cache-test-"));
  directories.push(created);
  return created;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((item) => rm(item, { recursive: true })));
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("preflight cache", () => {
  it("is reused by checks only", async () => {
    const root = await directory();
    expect(cacheEligible("release-equivalent")).toBe(false);
    await withPreflightCache("release-equivalent", (cache) => expect(cache).toBeNull(), { root });
    expect(await readdir(root)).toEqual([]);
  });

  it("starts cold, survives the run and is replaced when the toolchain changes", async () => {
    const root = await directory();
    await mkdir(path.join(root, "unrelated"));
    const first = await withPreflightCache("checks", (cache) => cache, {
      root,
      fingerprint: OLD,
    });
    expect(first).toBe(path.join(root, OLD));
    expect(await readdir(root)).toEqual([OLD, "unrelated"]);
    await withPreflightCache("checks", () => undefined, { root, fingerprint: CURRENT });
    expect(await readdir(root)).toEqual([CURRENT, "unrelated"]);
  });

  it("releases its lock after a failure", async () => {
    const root = await directory();
    await expect(
      withPreflightCache(
        "checks",
        () => {
          throw new Error("injected failure");
        },
        { root, fingerprint: CURRENT },
      ),
    ).rejects.toThrow("injected failure");
    expect(await readdir(root)).toEqual([CURRENT]);
  });

  it("falls back to an empty cache while another run holds it", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const root = await directory();
    const release = await tryLock(path.join(root, "lock"));
    await withPreflightCache("checks", (cache) => expect(cache).toBeNull(), { root });
    await release();
  });

  it("takes over the lock of a process that no longer exists", async () => {
    const lock = path.join(await directory(), "lock");
    await writeFile(lock, "2147483646\n");
    const release = await tryLock(lock);
    expect(release).toBeTypeOf("function");
    await release();
  });

  it("changes its key with any toolchain input", () => {
    const parts = { arch: "arm64", outputs: ["rustc 1.97.1"] };
    expect(fingerprintOf(parts)).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprintOf({ ...parts, arch: "x64" })).not.toBe(fingerprintOf(parts));
    expect(fingerprintOf({ ...parts, outputs: ["rustc 1.98.0"] })).not.toBe(fingerprintOf(parts));
  });

  it("keeps license tool keys independent from application build settings", () => {
    const host = {
      platform: "darwin",
      arch: "arm64",
      release: "27.0.0",
      outputs: ["rustc", "cargo"],
    };
    expect(licenseToolsFingerprintOf({ ...host, buildDebug: "0" })).toBe(
      licenseToolsFingerprintOf({ ...host, buildDebug: "1" }),
    );
    expect(licenseToolsFingerprintOf({ ...host, arch: "x64" })).not.toBe(
      licenseToolsFingerprintOf(host),
    );
    expect(licenseToolsFingerprintOf({ ...host, outputs: ["rustc-new", "cargo"] })).not.toBe(
      licenseToolsFingerprintOf(host),
    );
  });

  it("redirects only dependency and build directories, never HOME or secrets", () => {
    vi.stubEnv("TAURI_SIGNING_PRIVATE_KEY", "secret");
    const env = cleanEnvironment("/temp", "/cache");
    for (const key of [
      "CARGO_HOME",
      "CARGO_TARGET_DIR",
      "PNPM_STORE_DIR",
      "PNPM_CACHE_DIR",
      "COREPACK_HOME",
    ])
      expect(env[key]).toMatch(/^\/cache\//);
    expect(env.HOME).toBe("/temp/home");
    expect(env.TAURI_SIGNING_PRIVATE_KEY).toBeUndefined();
    expect(cleanEnvironment("/temp").CARGO_TARGET_DIR).toBe("/temp/cargo-target");
  });
});

describe("pinned cargo tools", () => {
  async function setup() {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const home = await directory();
    const installed = [];
    const exec = async (command, args) => {
      if (command !== "cargo") {
        const name = path.basename(command);
        return { code: 0, stdout: `${name} ${cargoTools[name]}\n` };
      }
      installed.push(args[1]);
      await mkdir(path.join(home, "bin"), { recursive: true });
      await writeFile(path.join(home, "bin", args[1]), "binary");
      return { code: 0 };
    };
    const unavailable = async () => {
      throw new Error("no published build in this test");
    };
    return {
      home,
      installed,
      run: (prebuilt = unavailable) => ensureCargoTools({ CARGO_HOME: home }, { exec, prebuilt }),
    };
  }

  it("installs on a cold cache and reuses verified binaries", async () => {
    const tools = await setup();
    await tools.run();
    await tools.run();
    expect(tools.installed).toEqual(Object.keys(cargoTools));
  });

  it("prefers a verified prebuilt archive and never builds from source", async () => {
    const tools = await setup();
    const prebuilt = async (name, _version, destination) => {
      await mkdir(destination, { recursive: true });
      await writeFile(path.join(destination, name), "binary");
      return { target: "aarch64-apple-darwin" };
    };
    await tools.run(prebuilt);
    expect(tools.installed).toEqual([]);
  });

  it("falls back to a source build when no prebuilt archive is usable", async () => {
    const tools = await setup();
    await tools.run(async () => {
      throw new Error("checksum mismatch");
    });
    expect(tools.installed).toEqual(Object.keys(cargoTools));
  });

  it("reinstalls a binary that changed or has no readable record", async () => {
    const tools = await setup();
    await tools.run();
    await writeFile(path.join(tools.home, "bin/cargo-deny"), "replaced");
    await tools.run();
    expect(tools.installed.slice(2)).toEqual(["cargo-deny"]);
    await writeFile(path.join(tools.home, "dayctl-tools.json"), "{");
    await tools.run();
    expect(tools.installed.slice(3)).toEqual(Object.keys(cargoTools));
  });

  it("fails when installation fails", async () => {
    const home = await directory();
    await expect(
      ensureCargoTools(
        { CARGO_HOME: home },
        {
          exec: async () => ({ code: 1 }),
          prebuilt: async () => {
            throw new Error("no published build in this test");
          },
        },
      ),
    ).rejects.toThrow("Installing pinned cargo-deny");
  });
});
