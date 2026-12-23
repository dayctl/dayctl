import { describe, expect, it, vi } from "vitest";
import { assetUrls, expectedDigest, installPrebuilt, releaseTarget } from "./prebuilt.mjs";

const payload = Buffer.from("archive bytes");
const digestOf = "d0e1fd5c6bce4e5b4e5b8eb0b7bd1bb4d3bbd1f17f0f2cfbdf3bf32eb96e1dd1";

function responder(archive, checksum) {
  return async (url) =>
    url.endsWith(".sha256")
      ? { ok: true, arrayBuffer: async () => Buffer.from(checksum) }
      : { ok: true, arrayBuffer: async () => archive };
}

describe("prebuilt license tools", () => {
  it("maps supported platforms to published release targets", () => {
    expect(releaseTarget("darwin", "arm64")).toBe("aarch64-apple-darwin");
    expect(releaseTarget("linux", "x64")).toBe("x86_64-unknown-linux-musl");
    expect(releaseTarget("sunos", "sparc")).toBeNull();
  });

  it("builds upstream release URLs pinned to the exact version", () => {
    const asset = assetUrls("cargo-deny", "0.20.2", "aarch64-apple-darwin");
    expect(asset.url).toBe(
      "https://github.com/EmbarkStudios/cargo-deny/releases/download/0.20.2/cargo-deny-0.20.2-aarch64-apple-darwin.tar.gz",
    );
    expect(asset.checksum).toBe(`${asset.url}.sha256`);
    expect(assetUrls("unknown-tool", "1.0.0", "aarch64-apple-darwin")).toBeNull();
  });

  it("reads a digest from both bare and BSD-style checksum files", () => {
    expect(expectedDigest(`${digestOf}\n`)).toBe(digestOf);
    expect(expectedDigest(`${digestOf} *cargo-about-0.9.3.tar.gz\n`)).toBe(digestOf);
    expect(() => expectedDigest("not a digest")).toThrow("SHA-256");
  });

  it("refuses an archive whose digest does not match the upstream checksum", async () => {
    const exec = vi.fn(async () => ({ code: 0, stdout: "", stderr: "" }));
    await expect(
      installPrebuilt("cargo-deny", "0.20.2", "/tmp/unused", {
        fetchImpl: responder(payload, "a".repeat(64)),
        exec,
        target: "aarch64-apple-darwin",
      }),
    ).rejects.toThrow("integrity verification");
    expect(exec).not.toHaveBeenCalled();
  });

  it("refuses a platform with no published build", async () => {
    await expect(
      installPrebuilt("cargo-deny", "0.20.2", "/tmp/unused", { target: null }),
    ).rejects.toThrow("No published");
  });

  it("surfaces an upstream download failure instead of installing nothing", async () => {
    await expect(
      installPrebuilt("cargo-deny", "0.20.2", "/tmp/unused", {
        fetchImpl: async () => ({ ok: false, status: 404 }),
        target: "aarch64-apple-darwin",
      }),
    ).rejects.toThrow("404");
  });
});
