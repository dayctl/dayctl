import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checksumAsset, updateCask } from "./update.mjs";

const source = readFileSync("scripts/homebrew/fixtures/yellowey.rb", "utf8");
const checksum = "b868dc54167b0a81b9cb2fb9773a72be176713d23f9c0de7b5f9f6a00456395b";
const roots = [];

async function createTap() {
  const root = await mkdtemp(join(tmpdir(), "yellowey-tap-test-"));
  roots.push(root);
  await mkdir(join(root, "Casks"));
  await writeFile(join(root, "Casks/yellowey.rb"), source);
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
    expect(calls).toEqual(["https://api.github.com/repos/yllwey/yellowey/releases/assets/2"]);
    await expect(
      checksumAsset({ ...asset, size: bytes.length - 1 }, "fixture-token"),
    ).rejects.toThrow(/exceeds/);
  });

  it("updates only the intended cask fields", async () => {
    const root = await createTap();
    expect(await updateCask(root, "0.1.9", "b".repeat(64))).toBe(true);
    const output = await readFile(join(root, "Casks/yellowey.rb"), "utf8");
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
    expect(await readFile(join(root, "Casks/yellowey.rb"), "utf8")).toBe(source);
  });

  it("refuses malformed cask structure without changing it", async () => {
    const root = await createTap();
    const path = join(root, "Casks/yellowey.rb");
    await writeFile(path, source.replace("auto_updates true", "auto_updates false"));
    const malformed = await readFile(path, "utf8");
    await expect(updateCask(root, "0.1.9", "b".repeat(64))).rejects.toThrow(/structure/);
    expect(await readFile(path, "utf8")).toBe(malformed);
  });
});
