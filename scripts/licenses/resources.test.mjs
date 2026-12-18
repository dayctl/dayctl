import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  LICENSE_RESOURCE_FILES,
  publishLicenseResources,
  validateResourceDirectory,
} from "./resources.mjs";

const roots = [];

async function directory() {
  const root = await mkdtemp(join(tmpdir(), "dayctl-resources-test-"));
  roots.push(root);
  return root;
}

async function writeResources(root, extras = {}) {
  const content = {
    LICENSE: "MIT License\nCopyright 2025 dayctl",
    "MPL-SOURCES.md": "Exact source archive references.",
    "THIRD_PARTY_NOTICES.md": "Third-party license scope.",
    "node.txt": "dayctl - Third-party JavaScript licenses\nPackage versions: 1",
    "rust.html": "<html><body>Rust licenses</body></html>",
    ...extras,
  };
  await Promise.all(
    Object.entries(content).map(([name, text]) => writeFile(join(root, name), text)),
  );
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("generated license resources", () => {
  it("validates complete deterministic resource sets", async () => {
    const root = await directory();
    await writeResources(root);
    const hashes = await validateResourceDirectory(root);
    expect([...hashes.keys()]).toEqual(LICENSE_RESOURCE_FILES);
  });

  it("rejects incomplete or malformed resource sets", async () => {
    const incomplete = await directory();
    await writeResources(incomplete);
    await rm(join(incomplete, "rust.html"));
    await expect(validateResourceDirectory(incomplete)).rejects.toThrow(/Incomplete/);

    const malformed = await directory();
    await writeResources(malformed, { "rust.html": "<html><script>unsafe()</script></html>" });
    await expect(validateResourceDirectory(malformed)).rejects.toThrow(/Malformed/);
  });

  it("keeps previous resources intact if a staged generation is invalid", async () => {
    const parent = await directory();
    const output = join(parent, "licenses");
    const stage = join(parent, "stage");
    await mkdir(output);
    await writeFile(join(output, "valid.txt"), "previous output");
    await mkdir(stage);
    await writeResources(stage);
    await rm(join(stage, "node.txt"));
    await expect(publishLicenseResources(stage, output)).rejects.toThrow(/Incomplete/);
    expect(await readFile(join(output, "valid.txt"), "utf8")).toBe("previous output");
  });

  it("replaces a complete resource directory after validation", async () => {
    const parent = await directory();
    const output = join(parent, "licenses");
    const stage = join(parent, "stage");
    await mkdir(output);
    await writeFile(join(output, "old"), "old");
    await mkdir(stage);
    await writeResources(stage);
    await publishLicenseResources(stage, output);
    expect(await validateResourceDirectory(output)).toHaveProperty(
      "size",
      LICENSE_RESOURCE_FILES.length,
    );
  });
});
