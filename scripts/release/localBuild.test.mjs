import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tauri } from "./bridgeArtifact.mjs";
import { signingEnvironment } from "./credentials.mjs";
import { buildTarget } from "./localBuild.mjs";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { writeProvenance } from "./provenance.mjs";
import { tarGz } from "./releaseFixtures.mjs";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";

const version = "1.2.3";
const [arm, intel] = macOSArtifacts(version);
const google = { id: "client-id", secret: "client-secret" };
const identity = {
  origin: "local",
  repository: "dayctl/dayctl",
  sha: "a".repeat(40),
  tag: "v1.2.3",
  builder: "toolchain",
};
const ciRun = { runId: "10", runAttempt: 1 };
let root;
let state;
let publicKey;
let signing;
let wrongSigning;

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

const archive = (binary) => tarGz([["dayctl.app/Contents/MacOS/dayctl", binary]]);
const writeBuild = async (artifact, directory, client = google) => {
  await writeFile(join(directory, artifact.dmg), `dmg ${artifact.arch}`);
  await writeFile(join(directory, artifact.archive), archive(`${client.id} ${client.secret}`));
};
const verifyPackages = async (directory, artifact) =>
  verifyUpdaterSignature({
    archive: await readFile(join(directory, artifact.archive)),
    signature: await readFile(join(directory, artifact.signature), "utf8"),
    publicKey,
  });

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
    signing,
    compile,
    download: vi.fn(async () => false),
    verifyPackages,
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
      signing,
      compile: (artifact, output) => writeBuild(artifact, output, client),
      verifyPackages,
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

  it("refuses a compilation without the requested Google client", async () => {
    const compile = (artifact, directory) =>
      writeBuild(artifact, directory, { id: "x", secret: "y" });
    await expect(build({ compile }).result).rejects.toThrow("another Google OAuth client");
  });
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
