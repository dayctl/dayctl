import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newCask } from "./cask.mjs";
import { checksumAsset, updateCask } from "./update.mjs";

const source = newCask("0.1.8", "a".repeat(64));
const checksum = "a".repeat(64);
const roots = [];

async function createTap() {
  const root = await mkdtemp(join(tmpdir(), "dayctl-tap-test-"));
  roots.push(root);
  await mkdir(join(root, "Casks"));
  await writeFile(join(root, "Casks/dayctl.rb"), source);
  return root;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Homebrew cask file updates", () => {
  it("hashes downloaded release bytes and enforces the published asset size", async () => {
    const bytes = Buffer.from("synthetic universal DMG");
    const calls = [];
    vi.stubGlobal("fetch", async (url) => {
      calls.push(String(url));
      return new Response(bytes);
    });
    const asset = { id: 2, size: bytes.length };
    expect(await checksumAsset(asset, "fixture-token")).toBe(
      createHash("sha256").update(bytes).digest("hex"),
    );
    expect(calls).toEqual(["https://api.github.com/repos/dayctl/dayctl/releases/assets/2"]);
    await expect(
      checksumAsset({ ...asset, size: bytes.length - 1 }, "fixture-token"),
    ).rejects.toThrow(/exceeds/);
  });

  it("updates only the intended cask fields", async () => {
    const root = await createTap();
    expect(await updateCask(root, "0.1.9", "b".repeat(64))).toBe(true);
    const output = await readFile(join(root, "Casks/dayctl.rb"), "utf8");
    expect(output).toContain('version "0.1.9"');
    expect(output).toContain(`sha256 "${"b".repeat(64)}"`);
    expect(
      output
        .replace('version "0.1.9"', 'version "0.1.8"')
        .replace(`sha256 "${"b".repeat(64)}"`, `sha256 "${checksum}"`),
    ).toBe(source);
  });

  it("leaves same-version cask unchanged and rejects stale releases", async () => {
    const root = await createTap();
    expect(await updateCask(root, "0.1.8", checksum)).toBe(false);
    await expect(updateCask(root, "0.1.7", "b".repeat(64))).rejects.toThrow(/downgrade/);
    expect(await readFile(join(root, "Casks/dayctl.rb"), "utf8")).toBe(source);
  });

  it("creates the first cask from the verified release", async () => {
    const root = await createTap();
    const path = join(root, "Casks/dayctl.rb");
    await rm(path);
    expect(await updateCask(root, "0.2.4", "b".repeat(64))).toBe(true);
    expect(await readFile(path, "utf8")).toBe(newCask("0.2.4", "b".repeat(64)));
  });

  it("refuses malformed cask structure without changing it", async () => {
    const root = await createTap();
    const path = join(root, "Casks/dayctl.rb");
    await writeFile(path, source.replace("auto_updates true", "auto_updates false"));
    const malformed = await readFile(path, "utf8");
    await expect(updateCask(root, "0.1.9", "b".repeat(64))).rejects.toThrow(/structure/);
    expect(await readFile(path, "utf8")).toBe(malformed);
  });
});
