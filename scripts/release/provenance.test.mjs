import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MACOS_TARGETS } from "./macosArtifacts.mjs";
import { assertProvenance, writeProvenance } from "./provenance.mjs";

const identity = {
  repository: "dayctl/dayctl",
  sha: "a".repeat(40),
  tag: "v0.2.7",
  runId: "10",
  runAttempt: 1,
};
const [target, other] = MACOS_TARGETS;
const files = ["app.dmg", "app.tar.gz"];
let directory;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "dayctl-provenance-test-"));
  for (const name of files) await writeFile(join(directory, name), name);
  await writeProvenance(directory, { identity, target, files });
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const check = (overrides = {}, expected = target) =>
  assertProvenance(directory, {
    identity: { ...identity, ...overrides },
    target: expected,
    files,
  });

describe("build provenance", () => {
  it("accepts the same run, including a later rerun of failed jobs", async () => {
    await expect(check()).resolves.toMatchObject({ target: target.target });
    await expect(check({ runAttempt: 3 })).resolves.toBeDefined();
  });

  it.each([
    ["another commit", { sha: "b".repeat(40) }],
    ["another tag", { tag: "v0.2.8" }],
    ["another workflow run", { runId: "11" }],
    ["another repository", { repository: "fork/dayctl" }],
    ["a later attempt than the current one", { runAttempt: 0 }],
  ])("rejects files from %s", async (_, overrides) => {
    await expect(check(overrides)).rejects.toThrow("provenance");
  });

  it("rejects the other architecture", async () => {
    await expect(check({}, { ...other, suffix: target.suffix })).rejects.toThrow("provenance");
  });

  it("rejects replaced, missing and extra files", async () => {
    await writeFile(join(directory, files[0]), "replaced");
    await expect(check()).rejects.toThrow("changed");
    await writeFile(join(directory, "stale.dmg"), "x");
    await expect(check()).rejects.toThrow("Unexpected or missing");
    await rm(join(directory, "stale.dmg"));
    await rm(join(directory, files[1]));
    await expect(check()).rejects.toThrow("Unexpected or missing");
  });
});

describe("local and mixed provenance", () => {
  const local = {
    origin: "local",
    repository: identity.repository,
    sha: identity.sha,
    tag: identity.tag,
    builder: "rustc; Xcode; node",
  };
  const record = async (value) => {
    await rm(join(directory, `provenance-${target.suffix}.json`));
    await writeProvenance(directory, { identity: value, target, files });
  };
  const assertAs = (value) => assertProvenance(directory, { identity: value, target, files });

  it("records a local build without a workflow run", async () => {
    await record(local);
    const result = await assertAs(local);
    expect(result).toMatchObject({ origin: "local", builder: local.builder });
    expect(result).not.toHaveProperty("runId");
    expect(result).not.toHaveProperty("runAttempt");
  });

  it("rejects a local build from another toolchain, commit or tag", async () => {
    await record(local);
    await expect(assertAs({ ...local, builder: "other" })).rejects.toThrow("provenance");
    await expect(assertAs({ ...local, sha: "b".repeat(40) })).rejects.toThrow("provenance");
    await expect(assertAs({ ...local, tag: "v9.9.9" })).rejects.toThrow("provenance");
  });

  it("rejects a local build that claims a workflow run", async () => {
    await record({ ...local, runId: "10", runAttempt: 2 });
    await expect(assertAs({ ...local, ciRuns: [identity] })).rejects.toThrow("provenance");
  });

  it("never lets a workflow run accept a local build", async () => {
    await record(local);
    await expect(assertAs(identity)).rejects.toThrow("provenance");
  });

  it("accepts a workflow build locally only from a run GitHub reports", async () => {
    await expect(assertAs({ ...local, ciRuns: [identity] })).resolves.toBeDefined();
    await expect(assertAs({ ...local, ciRuns: [] })).rejects.toThrow("provenance");
    await expect(assertAs(local)).rejects.toThrow("provenance");
    await expect(assertAs({ ...local, ciRuns: [{ runId: "11", runAttempt: 1 }] })).rejects.toThrow(
      "provenance",
    );
  });

  it("rejects an unknown origin", async () => {
    await record({ ...identity, origin: "elsewhere" });
    await expect(assertAs(identity)).rejects.toThrow("provenance");
  });
});
