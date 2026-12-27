import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { macOSArtifacts, releaseAssetNames, UPDATER_METADATA } from "./macosArtifacts.mjs";
import { createSplitUpdaterMetadata } from "./splitUpdaterMetadata.mjs";

vi.mock("./verifyMacOSApp.mjs", async (original) => ({
  ...(await original()),
  verifyArchitecturePackages: async (directory, artifact) => ({ signature: artifact.signature }),
  verifyUpdater: async () => {},
}));
const { verifyDraft } = await import("./verify-release.mjs");

const version = "1.2.3";
const tag = "v1.2.3";
const notes = "Notes";
const repository = "dayctl/dayctl";
const names = releaseAssetNames(version);
const packages = macOSArtifacts(version).flatMap((item) => [
  item.dmg,
  item.archive,
  item.signature,
]);
let directory;
let contents;
let release;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "dayctl-verify-draft-test-"));
  const [arm64, x86_64] = macOSArtifacts(version).map((item) => item.signature);
  const universal = names.find((name) => name.endsWith("universal.app.tar.gz.sig"));
  const metadata = createSplitUpdaterMetadata({
    repository,
    tag,
    version,
    notes,
    signatures: { arm64, x86_64, universal },
  });
  contents = Object.fromEntries(names.map((name) => [name, name]));
  contents[UPDATER_METADATA] = JSON.stringify(metadata);
  for (const name of names) await writeFile(join(directory, name), contents[name]);
  release = {
    id: 5,
    draft: true,
    tag_name: tag,
    body: notes,
    assets: names.map((name, index) => ({
      id: index + 1,
      name,
      state: "uploaded",
      size: contents[name].length,
      digest: `sha256:${"0".repeat(64)}`,
      uploader: { login: "github-actions[bot]" },
    })),
  };
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const client = {
  get: async () => release,
  download: async ({ name }, destination) => {
    await writeFile(destination, contents[name]);
    const sha256 = createHash("sha256").update(contents[name]).digest("hex");
    return { size: contents[name].length, sha256 };
  },
};
const paths = (files) => Object.fromEntries(files.map((name) => [name, join(directory, name)]));
const verify = (source) =>
  verifyDraft({ client, releaseId: 5, repository, tag, version, notes, publicKey: "", ...source });

describe("draft verification", () => {
  it("accepts matching local files, whoever uploaded them", async () => {
    release.assets[0].uploader.login = "maintainer";
    await expect(verify({ staged: directory })).resolves.toBe(release);
  });

  it("accepts the packages of the GitHub run that uploaded the draft", async () => {
    await expect(verify({ githubFiles: paths(packages) })).resolves.toBe(release);
  });

  it("never verifies a draft without files to compare", async () => {
    await expect(verify({})).rejects.toThrow("requires the local files");
    await expect(verify({ githubFiles: paths(packages.slice(1)) })).rejects.toThrow("requires");
  });

  it("refuses a GitHub draft with a file from somebody else", async () => {
    release.assets.at(-1).uploader.login = "maintainer";
    await expect(verify({ githubFiles: paths(packages) })).rejects.toThrow("did not upload");
  });

  it.each([["local"], ["GitHub"]])("refuses bytes that differ from the %s build", async (from) => {
    contents[packages[0]] = "replaced";
    const source = from === "local" ? { staged: directory } : { githubFiles: paths(packages) };
    await expect(verify(source)).rejects.toThrow("differs from the built file");
  });
});
