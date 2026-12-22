import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { tarGz, tarHeader, updaterKey } from "./releaseFixtures.mjs";
import { readTarGz, writeEntries } from "./tarArchive.mjs";
import { extractUpdater } from "./verifyMacOSApp.mjs";

const binary = "dayctl.app/Contents/MacOS/dayctl";
const valid = [
  ["dayctl.app/", "", { type: "5" }],
  [binary, "machine code", { mode: 0o755 }],
];

describe("updater archive reader", () => {
  it("reads regular files and directories", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dayctl-tar-test-"));
    try {
      await writeEntries(readTarGz(tarGz(valid)), directory);
      expect(await readFile(join(directory, binary), "utf8")).toBe("machine code");
      expect((await stat(join(directory, binary))).mode & 0o100).toBeTruthy();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("applies GNU long names and extended paths to the same checks", () => {
    const long = `dayctl.app/Contents/Resources/${"a".repeat(120)}`;
    const gnu = tarGz([
      ["././@LongLink", `${long}\0`, { type: "L" }],
      ["short", "x"],
    ]);
    expect(readTarGz(gnu)[0].path).toBe(long);
    const escape = tarGz([
      ["././@LongLink", "../outside\0", { type: "L" }],
      [binary, "x"],
    ]);
    expect(() => readTarGz(escape)).toThrow("unsafe path");
  });

  it.each([
    ["traversal", [["dayctl.app/../escape", "x"]], "unsafe path"],
    ["an absolute path", [["/etc/passwd", "x"]], "unsafe path"],
    ["another root", [["other.app/file", "x"]], "unsafe path"],
    ["a symlink", [[binary, "", { type: "2", link: "/bin/sh" }]], "link or special"],
    ["a hardlink", [[binary, "", { type: "1", link: "x" }]], "link or special"],
    ["a device", [[binary, "", { type: "3" }]], "link or special"],
    [
      "a duplicate member",
      [
        [binary, "a"],
        [binary, "b"],
      ],
      "duplicate",
    ],
    [
      "a case-colliding member",
      [
        [binary, "a"],
        [binary.toUpperCase().replace("DAYCTL.APP", "dayctl.app"), "b"],
      ],
      "duplicate",
    ],
    ["no members", [], "empty"],
  ])("rejects %s", (_, members, message) => {
    expect(() => readTarGz(tarGz(members))).toThrow(message);
  });

  it("rejects corrupt, truncated, trailing and oversized data", () => {
    const header = tarHeader(binary, { size: 4096 });
    expect(() => readTarGz(gzipSync(header))).toThrow("truncated");
    const corrupt = tarHeader(binary);
    corrupt[0] ^= 1;
    expect(() => readTarGz(gzipSync(corrupt))).toThrow("corrupt");
    const hidden = Buffer.concat([Buffer.alloc(1024), tarHeader(binary)]);
    expect(() => readTarGz(tarGz(valid, hidden))).toThrow("after its end marker");
    expect(() => readTarGz(tarGz(valid), { limits: { bytes: 1024, entries: 10 } })).toThrow();
    expect(() => readTarGz(tarGz(valid), { limits: { bytes: 1 << 20, entries: 1 } })).toThrow(
      "too many",
    );
  });

  it("extracts only archives signed by the configured key", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dayctl-signature-test-"));
    try {
      const bytes = tarGz(valid);
      const archive = join(directory, "updater.tar.gz");
      await writeFile(archive, bytes);
      const trusted = updaterKey();
      const signature = updaterKey().sign(bytes);
      await expect(
        extractUpdater({ archive, signature, publicKey: trusted.publicKey }, directory),
      ).rejects.toThrow();
      await expect(
        extractUpdater(
          { archive, signature: trusted.sign(bytes), publicKey: trusted.publicKey },
          directory,
        ),
      ).resolves.toBe(join(directory, "dayctl.app"));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
