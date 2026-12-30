import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checksumsOf } from "./checksums.mjs";
import { fakeGitHub } from "./fakeGitHub.mjs";
import {
  builtAssetNames,
  macOSArtifacts,
  releaseAssetNames,
  updaterBridge,
} from "./macosArtifacts.mjs";
import { appArchive, updaterKey } from "./releaseFixtures.mjs";

let github;
vi.mock("node:child_process", async (original) => {
  const real = await original();
  return {
    ...real,
    execFileSync: (command, args, options) =>
      command === process.execPath
        ? real.execFileSync(command, args, options)
        : github.execute(command, args),
  };
});
const { fetchBuild, signBuild, uploadSignatures } = await import("./signDraft.mjs");

const version = "1.2.3";
const tag = "v1.2.3";
const names = builtAssetNames(version);
let root, built, key, publicKey, checksums, directory, attempt;

const project = (pubkey) => ({
  "package.json": JSON.stringify({
    version,
    repository: { url: "https://github.com/dayctl/dayctl.git" },
  }),
  "CHANGELOG.md": `# Changelog\n\n## Unreleased\n\n## ${version}\n\n- **Fixed:** Something.\n`,
  "src-tauri/tauri.macos.conf.json": JSON.stringify({ plugins: { updater: { pubkey } } }),
});
const input = () => ({ tag, checksums, directory });
const sign = () => signBuild({ ...input(), env: key });
const newRunner = () => (directory = join(root, `runner-${(attempt += 1)}`));

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dayctl-sign-test-"));
  attempt = 0;
  const file = join(root, "updater.key");
  const tauri = resolve("node_modules/@tauri-apps/cli/tauri.js");
  const args = [tauri, "signer", "generate", "--ci", "--password", "test", "--write-keys", file];
  execFileSync(process.execPath, args, { stdio: "ignore" });
  key = {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(file, "utf8"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "test",
  };
  publicKey = readFileSync(`${file}.pub`, "utf8");
  built = mkdtempSync(join(root, "built-"));
  for (const { arch, archive, dmg } of macOSArtifacts(version)) {
    writeFileSync(join(built, archive), appArchive(version, [arch]));
    writeFileSync(join(built, dmg), dmg);
  }
  const universal = appArchive(version, ["arm64", "x86_64"]);
  writeFileSync(join(built, updaterBridge(version).archive), universal);
  checksums = checksumsOf(built, version);
}, 30_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

beforeEach(() => {
  github = fakeGitHub(project(publicKey));
  github.draft = true;
  github.execute("gh", ["release", "upload", tag, ...names.map((name) => join(built, name))]);
  newRunner();
});

describe("remote updater signing", () => {
  it("completes the draft, also when the run is repeated", async () => {
    for (let run = 0; run < 2; run += 1) {
      fetchBuild(input());
      await sign();
      await uploadSignatures(input());
      expect([...github.assets.keys()].sort()).toEqual(releaseAssetNames(version).sort());
      newRunner();
    }
  }, 30_000);

  it("repeats an interrupted upload of the signatures", async () => {
    fetchBuild(input());
    await sign();
    github.uploadsBeforeFailure = 1;
    await expect(uploadSignatures(input())).rejects.toThrow("connection lost");
    expect(github.assets.has("latest.json")).toBe(false);
    github.uploadsBeforeFailure = Infinity;
    await uploadSignatures(input());
    expect([...github.assets.keys()].sort()).toEqual(releaseAssetNames(version).sort());
  }, 30_000);

  it.each([
    ["a moved tag", () => (github.tagCommit = "b".repeat(40)), "has moved"],
    ["failed CI", () => (github.conclusion = "failure"), "CI has not succeeded"],
    ["a published release", () => (github.draft = false), "already published"],
    ["a missing draft", () => (github.draft = undefined), "No draft"],
    ["a missing file", () => github.assets.delete(names[0]), names[0]],
    ["a replaced file", () => (github.assets.get(names[0]).file = join(built, names[1])), "differ"],
  ])("refuses %s before signing", (_, change, message) => {
    change();
    expect(() => fetchBuild(input())).toThrow(message);
  });

  it.each(["", "v1.2.3 --draft=false", "main"])("refuses the tag name %j", (name) => {
    expect(() => fetchBuild({ ...input(), tag: name })).toThrow("tag is invalid");
  });

  it("does not sign files that changed after validation", async () => {
    fetchBuild(input());
    writeFileSync(join(directory, names[2]), "changed");
    await expect(sign()).rejects.toThrow("differ");
  });

  it("fails when the key does not belong to the public key of the application", async () => {
    github.files = project(updaterKey().publicKey);
    fetchBuild(input());
    await expect(sign()).rejects.toThrow("different key");
    await expect(uploadSignatures(input())).rejects.toThrow("different key");
    expect(github.assets.size).toBe(names.length);
  });

  it("does not upload to a release that was published meanwhile", async () => {
    fetchBuild(input());
    await sign();
    github.draft = false;
    await expect(uploadSignatures(input())).rejects.toThrow("already published");
    expect(github.assets.size).toBe(names.length);
  });
});
