import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  macOSArtifacts,
  releaseAssetNames,
  updaterBridge,
  UPDATER_METADATA,
} from "./macosArtifacts.mjs";
import { writeProvenance } from "./provenance.mjs";
import { publishDraft, publishVerifiedDraft, stageRelease } from "./publishDraft.mjs";
import { requireAssets } from "./verify-release.mjs";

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

const stage = (overrides = {}) =>
  stageRelease({
    artifacts: join(root, "artifacts"),
    bridge: join(root, "bridge"),
    output: join(root, "staged"),
    version,
    notes: "Notes",
    identity,
    ...overrides,
  });

function client({ existing = null, commit = identity.sha } = {}) {
  const calls = [];
  return {
    calls,
    tagCommit: async () => commit,
    findByTag: async () => existing,
    createDraft: async () => (calls.push("create"), { id: 5, assets: [] }),
    updateBody: async () => (calls.push("update"), existing),
    deleteAsset: async (id) => calls.push(`delete ${id}`),
    upload: async (release, name) => calls.push(`upload ${name}`),
  };
}

const publish = (fake, beforeChange) =>
  publishDraft({
    beforeChange,
    client: fake,
    output: join(root, "staged"),
    version,
    notes: "Notes",
    identity,
  });

describe("draft assembly", () => {
  it("stages every asset and one metadata file from both builds", async () => {
    await stage();
    const metadata = JSON.parse(await readFile(join(root, "staged", UPDATER_METADATA), "utf8"));
    expect(Object.keys(metadata.platforms)).toContain("darwin-universal");
    for (const name of releaseAssetNames(version))
      await expect(readFile(join(root, "staged", name))).resolves.toBeDefined();
  });

  it("refuses a missing or foreign architecture build", async () => {
    await expect(stage({ identity: { ...identity, runId: "11" } })).rejects.toThrow("provenance");
    await rm(join(root, "artifacts/release-x64"), { recursive: true });
    await expect(stage()).rejects.toThrow();
  });

  it("creates a draft and uploads the updater metadata last", async () => {
    const fake = client();
    await expect(publish(fake)).resolves.toBe(5);
    expect(fake.calls[0]).toBe("create");
    expect(fake.calls.at(-1)).toBe(`upload ${UPDATER_METADATA}`);
    expect(fake.calls).toHaveLength(1 + releaseAssetNames(version).length);
  });

  it("removes every earlier asset when retrying a matching draft", async () => {
    const fake = client({ existing: { id: 7, draft: true, assets: [{ id: 1 }, { id: 2 }] } });
    await expect(publish(fake)).resolves.toBe(7);
    expect(fake.calls.slice(0, 3)).toEqual(["update", "delete 1", "delete 2"]);
  });

  it("checks again before every change to an existing draft", async () => {
    const existing = { id: 7, draft: true, assets: [{ id: 1 }, { id: 2 }] };
    const fake = client({ existing });
    await publish(fake, async () => fake.calls.push("check"));
    expect(fake.calls.slice(0, 6)).toEqual([
      "check",
      "update",
      "check",
      "delete 1",
      "check",
      "delete 2",
    ]);
  });

  it("changes nothing when that check fails, and deletes nothing after a late failure", async () => {
    const existing = { id: 7, draft: true, assets: [{ id: 1 }] };
    const early = client({ existing });
    await expect(publish(early, () => Promise.reject(new Error("active")))).rejects.toThrow();
    expect(early.calls).toEqual([]);
    const late = client({ existing });
    const check = async () => {
      if (late.calls.length) throw new Error("active");
    };
    await expect(publish(late, check)).rejects.toThrow("active");
    expect(late.calls).toEqual(["update"]);
  });

  it("deletes nothing when the draft was published meanwhile", async () => {
    const fake = client({ existing: { id: 7, draft: true, assets: [{ id: 1 }] } });
    fake.updateBody = async () => ({ id: 7, draft: false, assets: [{ id: 1 }] });
    await expect(publish(fake)).rejects.toThrow("immutable");
    expect(fake.calls).toEqual([]);
  });

  it("never changes a published release or a moved tag", async () => {
    const published = client({ existing: { id: 7, draft: false, assets: [{ id: 1 }] } });
    await expect(publish(published)).rejects.toThrow("immutable");
    const moved = client({ commit: "b".repeat(40) });
    await expect(publish(moved)).rejects.toThrow("no longer resolves");
    expect([...published.calls, ...moved.calls]).toEqual([]);
  });

  it("requires exactly the expected uploaded assets", () => {
    const assets = releaseAssetNames(version).map((name, index) => ({
      id: index + 1,
      name,
      state: "uploaded",
      size: 1,
      digest: `sha256:${createHash("sha256").update(name).digest("hex")}`,
    }));
    const names = releaseAssetNames(version);
    expect(requireAssets({ assets }, names)).toHaveLength(names.length);
    expect(() => requireAssets({ assets: assets.slice(1) }, names)).toThrow(
      "missing or unexpected",
    );
    expect(() => requireAssets({ assets: [...assets, assets[0]] }, names)).toThrow();
    expect(() => requireAssets({ assets: [...assets.slice(1), assets[1]] }, names)).toThrow();
    expect(() =>
      requireAssets({ assets: [{ ...assets[0], digest: null }, ...assets.slice(1)] }, names),
    ).toThrow("valid asset");
  });
});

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
