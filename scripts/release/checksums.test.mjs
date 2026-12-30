import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checksumsOf, parseChecksums, recordBuild, recordedBuild } from "./checksums.mjs";
import { builtAssetNames } from "./macosArtifacts.mjs";

const version = "1.2.3";
const names = builtAssetNames(version);
let directory, record, checksums;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "dayctl-checksums-test-"));
  record = join(directory, "build.json");
  for (const name of names) writeFileSync(join(directory, name), name);
  checksums = checksumsOf(directory, version);
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe("build checksums", () => {
  it("reuses an unchanged build of the same commit only", () => {
    recordBuild(record, { commit: "abc", checksums });
    expect(recordedBuild(record, { commit: "abc", directory, version })).toBe(checksums);
    expect(recordedBuild(record, { commit: "def", directory, version })).toBeUndefined();
  });

  it("does not reuse a missing, damaged or incomplete build", () => {
    const reuse = () => recordedBuild(record, { commit: "abc", directory, version });
    expect(reuse()).toBeUndefined();
    writeFileSync(record, "{");
    expect(reuse()).toBeUndefined();
    recordBuild(record, { commit: "abc", checksums });
    writeFileSync(join(directory, names[0]), "changed");
    expect(reuse()).toBeUndefined();
    rmSync(join(directory, names[0]));
    expect(reuse()).toBeUndefined();
  });

  it.each([
    ["nothing", () => undefined],
    ["a missing file", () => checksums.split("\n").slice(1).join("\n")],
    ["an extra file", () => `${checksums}\n${"0".repeat(64)}  extra`],
    ["a path", () => checksums.replace(names[0], `../${names[0]}`)],
    ["another version", () => checksums.replaceAll(version, "1.2.4")],
  ])("rejects checksums that list %s", (_, text) => {
    expect(() => parseChecksums(text(), version)).toThrow("do not list exactly");
  });
});
