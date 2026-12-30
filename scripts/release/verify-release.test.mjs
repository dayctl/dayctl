import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { releaseAssetNames, updaterArtifacts, UPDATER_METADATA } from "./macosArtifacts.mjs";
import { updaterKey } from "./releaseFixtures.mjs";
import { createSplitUpdaterMetadata } from "./splitUpdaterMetadata.mjs";

vi.mock("./verifyMacOSApp.mjs", async (original) => ({
  ...(await original()),
  verifyPackages: async () => {},
}));
const { verifyRelease } = await import("./verify-release.mjs");

const expected = {
  version: "1.2.3",
  tag: "v1.2.3",
  notes: "Notes",
  repository: "dayctl/dayctl",
};
const names = releaseAssetNames(expected.version);
const key = updaterKey();
let directory;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "dayctl-verify-release-test-"));
  const signatures = {};
  for (const name of names) await writeFile(join(directory, name), name);
  for (const { arch, archive, signature } of updaterArtifacts(expected.version)) {
    signatures[arch] = key.sign(Buffer.from(archive));
    await writeFile(join(directory, signature), signatures[arch]);
  }
  const metadata = createSplitUpdaterMetadata({ ...expected, signatures });
  await writeFile(join(directory, UPDATER_METADATA), JSON.stringify(metadata));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const verify = (changes) =>
  verifyRelease(directory, { ...expected, publicKey: key.publicKey, ...changes });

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

  it("rejects changed archives and signatures of another key", async () => {
    const [{ archive, signature }] = updaterArtifacts(expected.version);
    await writeFile(join(directory, archive), "changed");
    await expect(verify()).rejects.toThrow("does not verify");
    await writeFile(join(directory, archive), archive);
    await writeFile(join(directory, signature), updaterKey().sign(Buffer.from(archive)));
    await expect(verify()).rejects.toThrow();
  });

  it("rejects updater metadata for other notes", async () => {
    await expect(verify({ notes: "Other" })).rejects.toThrow("notes mismatch");
  });
});
