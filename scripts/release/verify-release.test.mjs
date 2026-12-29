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
const { verifyRelease } = await import("./verify-release.mjs");

const expected = {
  version: "1.2.3",
  tag: "v1.2.3",
  notes: "Notes",
  repository: "dayctl/dayctl",
};
const names = releaseAssetNames(expected.version);
let directory;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "dayctl-verify-release-test-"));
  const [arm64, x86_64] = macOSArtifacts(expected.version).map((item) => item.signature);
  const universal = names.find((name) => name.endsWith("universal.app.tar.gz.sig"));
  const metadata = createSplitUpdaterMetadata({
    ...expected,
    signatures: { arm64, x86_64, universal },
  });
  for (const name of names) await writeFile(join(directory, name), name);
  await writeFile(join(directory, UPDATER_METADATA), JSON.stringify(metadata));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const verify = (changes) => verifyRelease(directory, { ...expected, publicKey: "", ...changes });

describe("release verification", () => {
  it("accepts the complete set of files", async () => {
    await expect(verify()).resolves.toBeUndefined();
  });

  it("rejects a missing or extra file", async () => {
    await writeFile(join(directory, "extra"), "extra");
    await expect(verify()).rejects.toThrow("missing or unexpected");
    await rm(join(directory, "extra"));
    await rm(join(directory, names[0]));
    await expect(verify()).rejects.toThrow("missing or unexpected");
  });

  it("rejects updater metadata for other notes", async () => {
    await expect(verify({ notes: "Other" })).rejects.toThrow("notes mismatch");
  });
});
