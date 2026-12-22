import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertOnlyVersionAndChecksumChanged,
  newCask,
  readCaskVersionAndChecksum,
  selectReleaseDmgs,
  updateCaskText,
  validateGeneratedCask,
} from "./cask.mjs";
import { updateFromRelease } from "./update.mjs";
import { verifyRemoteCask } from "./verify.mjs";

const universal = newCask("0.2.6", "a".repeat(64));
const checksums = { arm64: "b".repeat(64), x86_64: "c".repeat(64) };
const roots = [];
const dmg = (suffix, id, bytes = Buffer.from(suffix)) => {
  const name = `dayctl_0.2.7_${suffix}.dmg`;
  return {
    id,
    name,
    state: "uploaded",
    size: bytes.length,
    digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    browser_download_url: `https://github.com/dayctl/dayctl/releases/download/v0.2.7/${name}`,
  };
};
const release = {
  id: 7,
  tag_name: "v0.2.7",
  draft: false,
  prerelease: false,
  assets: [dmg("aarch64", 1), dmg("x64", 2)],
};

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("architecture-specific cask", () => {
  it("moves a universal cask to split downloads and changes nothing else", () => {
    const { source, changed } = updateCaskText(universal, "0.2.7", checksums);
    expect(changed).toBe(true);
    expect(source).toBe(newCask("0.2.7", checksums));
    expect(source).toContain('arch arm: "aarch64", intel: "x64"');
    expect(source).toContain("dayctl_#{version}_#{arch}.dmg");
    expect(() => assertOnlyVersionAndChecksumChanged(universal, source)).not.toThrow();
    expect(() => validateGeneratedCask(source, "0.2.7", checksums)).not.toThrow();
    expect(() =>
      assertOnlyVersionAndChecksumChanged(universal, source.replace('app "dayctl.app"', "")),
    ).toThrow();
  });

  it("is idempotent, monotonic and never returns to universal", () => {
    const split = newCask("0.2.7", checksums);
    expect(updateCaskText(split, "0.2.7", checksums).changed).toBe(false);
    expect(() => updateCaskText(split, "0.2.7", { ...checksums, x86_64: "d".repeat(64) })).toThrow(
      "different checksum",
    );
    expect(() => updateCaskText(split, "0.2.6", "a".repeat(64))).toThrow("downgrade");
    expect(() => updateCaskText(split, "0.2.8", "a".repeat(64))).toThrow("universal");
  });

  it.each([
    { arm64: "b".repeat(64) },
    { arm64: "b".repeat(64), x86_64: "short" },
    { arm64: "B".repeat(64), x86_64: "c".repeat(64) },
  ])("rejects malformed checksums", (value) => {
    expect(() => newCask("0.2.7", value)).toThrow("checksum");
  });

  it("rejects swapped architecture mappings", () => {
    const swapped = newCask("0.2.7", checksums).replace(
      'arm: "aarch64", intel: "x64"',
      'arm: "x64", intel: "aarch64"',
    );
    expect(() => readCaskVersionAndChecksum(swapped)).toThrow("arch");
  });

  it("selects both DMGs, keeps universal history and rejects partial or mixed releases", () => {
    expect(selectReleaseDmgs(release, "0.2.7").map((item) => item.arch)).toEqual([
      "arm64",
      "x86_64",
    ]);
    const old = { assets: [dmg("universal", 3)] };
    expect(selectReleaseDmgs(old, "0.2.7")).toEqual([{ arch: null, asset: old.assets[0] }]);
    expect(() => selectReleaseDmgs({ assets: [release.assets[0]] }, "0.2.7")).toThrow(
      "exactly one",
    );
    expect(() =>
      selectReleaseDmgs({ assets: [...release.assets, dmg("universal", 3)] }, "0.2.7"),
    ).toThrow("mixes");
  });

  it("writes independent digests from a published release and verifies the remote cask", async () => {
    const root = await mkdtemp(join(tmpdir(), "dayctl-split-tap-"));
    roots.push(root);
    await mkdir(join(root, "Casks"));
    await writeFile(join(root, "Casks/dayctl.rb"), universal);
    vi.stubGlobal("fetch", async (url) => {
      const address = String(url);
      if (address.includes("/releases/tags/")) return Response.json(release);
      if (address.endsWith("/assets/1")) return new Response("aarch64");
      if (address.endsWith("/assets/2")) return new Response("x64");
      return new Response(await readFile(join(root, "Casks/dayctl.rb"), "utf8"));
    });
    const result = await updateFromRelease({ tag: "v0.2.7", tapDirectory: root });
    expect(result.checksum.arm64).not.toBe(result.checksum.x86_64);
    await expect(verifyRemoteCask("v0.2.7")).resolves.toEqual({
      version: "0.2.7",
      sha256: result.checksum,
    });
  });

  it("refuses a draft release", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ...release, draft: true }));
    await expect(updateFromRelease({ tag: "v0.2.7", tapDirectory: "." })).rejects.toThrow(
      "published",
    );
  });
});
