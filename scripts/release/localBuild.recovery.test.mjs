import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tauri } from "./bridgeArtifact.mjs";
import { signingEnvironment } from "./credentials.mjs";
import { buildTarget } from "./localBuild.mjs";

import { writeProvenance } from "./provenance.mjs";

import {
  version,
  arm,
  google,
  microsoft,
  identity,
  verifyPackages,
  writeBuild,
} from "./localBuild.testSupport.mjs";

const ciRun = { runId: "10", runAttempt: 1 };
let root;
let state;
let publicKey;
let signing;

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

const downloadFrom = (record, { client, corrupt } = {}) =>
  vi.fn(async (runId, name, directory) => {
    const source = await mkdtemp(join(state, "source-"));
    await buildTarget({
      artifact: arm,
      state: source,
      version,
      identity,
      ciRuns: [],
      publicKey,
      google: client ?? google,
      microsoft,
      signing,
      compile: (artifact, output) => writeBuild(artifact, output, client),
      verifyPackages: verifyPackages(publicKey),
    });
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    const files = [arm.dmg, arm.archive, arm.signature];
    for (const file of files)
      await writeFile(
        join(directory, file),
        await readFile(join(source, `release-${arm.suffix}`, file)),
      );
    await writeProvenance(directory, { identity: record, target: arm, files });
    if (corrupt) await writeFile(join(directory, arm.dmg), "corrupt");
    return true;
  });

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
}, 30_000);
afterAll(() => rm(root, { recursive: true, force: true }));
beforeEach(async () => {
  state = await mkdtemp(join(root, "state-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("recovery from a GitHub run", () => {
  const github = { ...identity, origin: "github", ...ciRun };
  delete github.builder;

  it("reuses a valid build and resumes with it", async () => {
    const first = build({ ciRuns: [ciRun], download: downloadFrom(github) });
    await expect(first.result).resolves.toBe("GitHub run 10");
    expect(first.compile).not.toHaveBeenCalled();
    const second = build({ ciRuns: [ciRun] });
    await expect(second.result).resolves.toBe("reused");
    expect(second.download).not.toHaveBeenCalled();
  });

  it.each([
    ["another run", { ...github, runId: "11" }, {}],
    ["another commit", { ...github, sha: "b".repeat(40) }, {}],
    ["another version", { ...github, tag: "v9.9.9" }, {}],
    ["damaged files", github, { corrupt: true }],
    ["another Google client", github, { client: { id: "x", secret: "y" } }],
  ])("discards %s and builds locally", async (_, record, options) => {
    const attempt = build({ ciRuns: [ciRun], download: downloadFrom(record, options) });
    await expect(attempt.result).resolves.toBe("built");
    expect(attempt.compile).toHaveBeenCalledOnce();
  });

  it("builds locally when the run left no artifact", async () => {
    await expect(build({ ciRuns: [ciRun] }).result).resolves.toBe("built");
  });
});
