import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checksumsOf } from "./checksums.mjs";
import { fakeGitHub } from "./fakeGitHub.mjs";
import { builtAssetNames, signedAssetNames } from "./macosArtifacts.mjs";

let github;
vi.mock("node:child_process", async (original) => ({
  ...(await original()),
  execFileSync: (command, args) => github.execute(command, args),
}));
const { uploadBuild } = await import("./draftAssets.mjs");

const version = "1.2.3";
const names = builtAssetNames(version);
let directory;

const upload = () =>
  uploadBuild({
    tag: "v1.2.3",
    version,
    directory,
    checksums: checksumsOf(directory, version),
    notesFile: "notes.md",
  });

beforeEach(() => {
  github = fakeGitHub();
  directory = mkdtempSync(join(tmpdir(), "dayctl-draft-test-"));
  for (const name of names) writeFileSync(join(directory, name), name);
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe("draft upload", () => {
  it("creates a draft for the existing tag with the built files", () => {
    upload();
    expect(github.called("release create")[0]).toContain("--draft --verify-tag");
    expect([...github.assets.keys()].sort()).toEqual([...names].sort());
  });

  it("continues an interrupted upload without repeating finished files", () => {
    github.uploadsBeforeFailure = 2;
    expect(upload).toThrow("connection lost");
    github.uploadsBeforeFailure = Infinity;
    upload();
    const [, second] = github.called("release upload");
    expect(names.filter((name) => second.includes(name))).toEqual(names.slice(2));
    expect([...github.assets.values()].every((asset) => asset.state === "uploaded")).toBe(true);
  });

  it("uploads nothing when the draft already holds the build", () => {
    upload();
    upload();
    expect(github.called("release upload")).toHaveLength(1);
    expect(github.called("release create")).toHaveLength(1);
  });

  it("removes signatures, unexpected files and files of another build", () => {
    upload();
    for (const name of [...signedAssetNames(version), "extra.txt"])
      github.assets.set(name, { state: "uploaded", digest: "sha256:old" });
    writeFileSync(join(directory, names[0]), "new build");
    upload();
    expect([...github.assets.keys()].sort()).toEqual([...names].sort());
    expect(github.called("release upload")[1]).toContain(names[0]);
    expect(github.called("release upload")[1]).not.toContain(names[1]);
  });

  it("does not touch a published release", () => {
    upload();
    github.draft = false;
    const before = github.calls.length;
    expect(upload).toThrow("already published");
    expect(github.calls.slice(before).every((call) => call.includes("release list"))).toBe(true);
  });

  it("reports files that GitHub stored differently", () => {
    const { execute } = github;
    github.execute = (command, args) => {
      const result = execute(command, args);
      if (args[1] === "upload") github.assets.get(names[0]).digest = "sha256:corrupt";
      return result;
    };
    expect(upload).toThrow("incomplete");
  });
});
