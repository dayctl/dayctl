import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { macOSArtifacts, updaterBridge } from "./macosArtifacts.mjs";
import { writeProvenance } from "./provenance.mjs";
import { publishVerifiedDraft } from "./publishDraft.mjs";

const version = "0.2.7";

const identity = {
  repository: "dayctl/dayctl",
  sha: "a".repeat(40),
  tag: "v0.2.7",
  runId: "10",
  runAttempt: 1,
};

let root;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "dayctl-publish-test-"));
  await mkdir(join(root, "bridge"));
  for (const name of Object.values(updaterBridge(version)))
    if (name.includes(".tar.gz")) await writeFile(join(root, "bridge", name), "bridge");
  for (const artifact of macOSArtifacts(version)) {
    const directory = join(root, "artifacts", `release-${artifact.suffix}`);
    const files = [artifact.dmg, artifact.archive, artifact.signature];
    await mkdir(directory, { recursive: true });
    for (const name of files) await writeFile(join(directory, name), name);
    await writeProvenance(directory, { identity, target: artifact, files });
  }
});

afterEach(() => rm(root, { recursive: true, force: true }));

describe("publication", () => {
  const asset = { id: 1, name: "a", size: 3, digest: "sha256:a" };
  const draft = {
    id: 5,
    draft: true,
    prerelease: false,
    tag_name: identity.tag,
    body: "Notes",
    assets: [asset],
  };
  const publishWith = (current, commit = identity.sha, beforeChange = async () => {}) => {
    const published = [];
    const fake = {
      tagCommit: async () => commit,
      get: async () => current,
      publish: async (id) => (published.push(id), { ...current, draft: false }),
    };
    const result = publishVerifiedDraft({
      client: fake,
      verified: draft,
      tag: identity.tag,
      sha: identity.sha,
      beforeChange,
    });
    return { result, published };
  };

  it("publishes the draft that was verified", async () => {
    const { result, published } = publishWith(structuredClone(draft));
    await expect(result).resolves.toMatchObject({ draft: false });
    expect(published).toEqual([5]);
  });

  it.each([
    ["a replaced asset", { assets: [{ ...asset, id: 2 }] }, "changed after verification"],
    ["changed bytes", { assets: [{ ...asset, digest: "sha256:b" }] }, "changed after"],
    ["an added asset", { assets: [asset, { ...asset, id: 2, name: "b" }] }, "changed after"],
    ["changed notes", { body: "Other" }, "changed after verification"],
    ["a prerelease", { prerelease: true }, "changed after verification"],
    ["an already published release", { draft: false }, "immutable"],
  ])("refuses %s", async (_, change, message) => {
    const { result, published } = publishWith({ ...draft, ...change });
    await expect(result).rejects.toThrow(message);
    expect(published).toEqual([]);
  });

  it("refuses when a GitHub release run is active", async () => {
    const active = () => Promise.reject(new Error("is active"));
    const { result, published } = publishWith(draft, identity.sha, active);
    await expect(result).rejects.toThrow("is active");
    expect(published).toEqual([]);
  });

  it("refuses a moved tag", async () => {
    const { result, published } = publishWith(draft, "b".repeat(40));
    await expect(result).rejects.toThrow("no longer resolves");
    expect(published).toEqual([]);
  });
});
