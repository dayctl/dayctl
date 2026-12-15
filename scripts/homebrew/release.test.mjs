import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateFromRelease } from "./update.mjs";
import { verifyRemoteCask } from "./verify.mjs";

const source = readFileSync("scripts/homebrew/fixtures/yellowey.rb", "utf8");
const dmgBytes = Buffer.from("synthetic universal DMG");
const sha = createHash("sha256").update(dmgBytes).digest("hex");
const roots = [];

function release(version, overrides = {}, assetOverrides = {}) {
  const name = `yellowey_${version}_universal.dmg`;
  return {
    id: 7,
    tag_name: `v${version}`,
    draft: false,
    prerelease: false,
    assets: [
      {
        id: 9,
        name,
        state: "uploaded",
        size: dmgBytes.length,
        digest: `sha256:${sha}`,
        browser_download_url: `https://github.com/yllwey/yellowey/releases/download/v${version}/${name}`,
        ...assetOverrides,
      },
    ],
    ...overrides,
  };
}

function stubGitHub(metadata, bytes = dmgBytes) {
  const fetch = vi.fn(async (url) =>
    String(url).includes("/releases/assets/") ? new Response(bytes) : Response.json(metadata),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function tap(text = source) {
  const root = await mkdtemp(join(tmpdir(), "yellowey-release-test-"));
  roots.push(root);
  await mkdir(join(root, "Casks"));
  await writeFile(join(root, "Casks/yellowey.rb"), text);
  return root;
}
const read = (root) => readFile(join(root, "Casks/yellowey.rb"), "utf8");
const run = (root, tag, extra = {}) =>
  updateFromRelease({ tag, token: "fixture-token", tapDirectory: root, ...extra });

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("release to cask pipeline", () => {
  it("updates 0.1.8 to 0.2.2 with the verified digest", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    stubGitHub(release("0.2.2"));
    const root = await tap();
    expect(await run(root, "v0.2.2")).toMatchObject({ version: "0.2.2", checksum: sha });
    const output = await read(root);
    expect(output).toContain('version "0.2.2"');
    expect(output).toContain(`sha256 "${sha}"`);
  });

  it("is a successful no-op for the identical release and rejects a changed artifact", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    stubGitHub(release("0.2.2"));
    const root = await tap();
    await run(root, "v0.2.2");
    const first = await read(root);
    expect((await run(root, "v0.2.2")).changed).toBe(false);
    expect(await read(root)).toBe(first);

    stubGitHub(release("0.2.2", {}, { digest: `sha256:${"e".repeat(64)}` }), Buffer.from("other"));
    await expect(run(root, "v0.2.2")).rejects.toThrow();
    expect(await read(root)).toBe(first);
  });

  it("rejects stale releases without touching the cask", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const root = await tap(source.replace("0.1.8", "0.2.2"));
    stubGitHub(release("0.2.0"));
    await expect(run(root, "v0.2.0")).rejects.toThrow(/downgrade/);
    expect(await read(root)).toContain('version "0.2.2"');
  });

  it("supports dry runs that never write", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    stubGitHub(release("0.2.2"));
    const root = await tap();
    expect((await run(root, "v0.2.2", { dryRun: true })).changed).toBe(true);
    expect(await read(root)).toBe(source);
    expect(log.mock.calls.flat().join("\n")).toContain('+  version "0.2.2"');
  });

  it.each([
    ["draft", release("0.2.2", { draft: true })],
    ["prerelease", release("0.2.2", { prerelease: true })],
    ["missing asset", release("0.2.2", { assets: [] })],
    ["empty asset", release("0.2.2", {}, { size: 0 })],
    [
      "foreign download URL",
      release("0.2.2", {}, { browser_download_url: "https://example.test/a.dmg" }),
    ],
    ["malformed digest", release("0.2.2", {}, { digest: "sha256:zz" })],
    ["mismatched digest", release("0.2.2", {}, { digest: `sha256:${"a".repeat(64)}` })],
  ])("fails on %s without modifying the tap", async (_name, metadata) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    stubGitHub(metadata);
    const root = await tap();
    await expect(run(root, "v0.2.2")).rejects.toThrow();
    expect(await read(root)).toBe(source);
  });

  it("rejects malformed tags before any request, truncated downloads and bad HTTP responses", async () => {
    const fetch = stubGitHub(release("0.2.2"));
    const root = await tap();
    await expect(run(root, "v0.2.2-rc.1")).rejects.toThrow();
    await expect(run(root, "../v0.2.2")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();

    stubGitHub(release("0.2.2"), Buffer.from("short"));
    await expect(run(root, "v0.2.2")).rejects.toThrow(/size/);
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 503 }));
    await expect(run(root, "v0.2.2")).rejects.toThrow(/503/);
    vi.stubGlobal("fetch", async () => new Response("<html>"));
    await expect(run(root, "v0.2.2")).rejects.toThrow(/valid JSON/);
    expect(await read(root)).toBe(source);
  });

  it("does not leak the token into errors", async () => {
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 500 }));
    const root = await tap();
    const error = await run(root, "v0.2.2").catch((caught) => caught);
    expect(error.message).not.toContain("fixture-token");
  });
});

describe("remote cask verification", () => {
  it("passes only when the remote cask serves the release version and digest", async () => {
    const remote = source
      .replace("0.1.8", "0.2.2")
      .replace(/sha256 "[a-f0-9]{64}"/, `sha256 "${sha}"`);
    const serve = (text) =>
      vi.stubGlobal("fetch", async (url) =>
        String(url).includes("/homebrew-tap/contents/")
          ? new Response(text)
          : Response.json(release("0.2.2")),
      );
    serve(remote);
    expect(await verifyRemoteCask("v0.2.2")).toEqual({ version: "0.2.2", sha256: sha });
    serve(source);
    await expect(verifyRemoteCask("v0.2.2")).rejects.toThrow(/serves 0.1.8/);
  });
});
