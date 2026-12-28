import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tauri } from "./bridgeArtifact.mjs";
import { signingEnvironment } from "./credentials.mjs";
import { buildTarget } from "./localBuild.mjs";

import {
  version,
  arm,
  intel,
  google,
  microsoft,
  identity,
  verifyPackages,
  writeBuild,
} from "./localBuild.testSupport.mjs";

let root;
let state;
let publicKey;
let signing;
let wrongSigning;

const build = (overrides = {}) => {
  const compile = vi.fn((artifact, directory) => writeBuild(artifact, directory));
  const input = {
    artifact: arm,
    state,
    version,
    identity,
    ciRuns: [],
    publicKey,
    google,
    microsoft,
    signing,
    compile,
    download: vi.fn(async () => false),
    verifyPackages: verifyPackages(publicKey),
    ...overrides,
  };
  return { result: buildTarget(input), compile: input.compile, download: input.download };
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "dayctl-local-build-test-"));
  const key = join(root, "updater.key");
  execFileSync(
    process.execPath,
    [tauri, "signer", "generate", "--ci", "-w", key, "-p", "pass word"],
    {
      stdio: "ignore",
    },
  );
  await chmod(key, 0o600);
  publicKey = await readFile(`${key}.pub`, "utf8");
  signing = await signingEnvironment("pass word", {}, key);
  wrongSigning = await signingEnvironment("password", {}, key);
}, 30_000);
afterAll(() => rm(root, { recursive: true, force: true }));
beforeEach(async () => {
  state = await mkdtemp(join(root, "state-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("local build resume", () => {
  it("builds once and reuses the verified result", async () => {
    await expect(build().result).resolves.toBe("built");
    const again = build();
    await expect(again.result).resolves.toBe("reused");
    expect(again.compile).not.toHaveBeenCalled();
  });

  it("keeps the compiled archive when signing fails", async () => {
    await expect(build({ signing: wrongSigning }).result).rejects.toThrow("signing failed");
    const retry = build();
    await expect(retry.result).resolves.toBe("signed the earlier compilation");
    expect(retry.compile).not.toHaveBeenCalled();
  });

  it("keeps one architecture when the other fails, and never reuses a partial one", async () => {
    await build().result;
    const failing = build({
      artifact: intel,
      compile: async (artifact, directory) => {
        await writeFile(join(directory, artifact.dmg), "partial");
        throw new Error("compiler failed");
      },
    });
    await expect(failing.result).rejects.toThrow("compiler failed");
    await expect(build().result).resolves.toBe("reused");
    await expect(build({ artifact: intel }).result).resolves.toBe("built");
  });

  it.each([
    ["another commit", { identity: { ...identity, sha: "b".repeat(40) } }],
    ["another toolchain", { identity: { ...identity, builder: "other" } }],
  ])("rebuilds for %s", async (_, change) => {
    await build().result;
    const next = build(change);
    await expect(next.result).resolves.toBe("built");
    expect(next.compile).toHaveBeenCalledOnce();
  });

  it("rebuilds when the Google client changed or a file was modified", async () => {
    await build().result;
    const other = { id: "other-id", secret: "other-secret" };
    const compile = vi.fn((artifact, directory) => writeBuild(artifact, directory, other));
    await expect(build({ google: other, compile }).result).resolves.toBe("built");
    for (const directory of ["release-aarch64", "compiled-aarch64"])
      await writeFile(join(state, directory, arm.dmg), "modified");
    await expect(build({ google: other, compile }).result).resolves.toBe("built");
    expect(compile).toHaveBeenCalledTimes(2);
  });

  it("refuses a compilation without the requested Microsoft client", async () => {
    const compile = (artifact, directory) =>
      writeBuild(artifact, directory, { ...google, microsoft: "other" });
    await expect(build({ compile }).result).rejects.toThrow("Microsoft");
  });

  it("refuses a compilation without the requested Google client", async () => {
    const compile = (artifact, directory) =>
      writeBuild(artifact, directory, { id: "x", secret: "y" });
    await expect(build({ compile }).result).rejects.toThrow("another Google OAuth client");
  });
});
