import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertShardsCoverAllFiles, shardFiles, WEBKIT_SHARDS } from "./webkitShards.mjs";

const root = path.resolve(import.meta.dirname, "../..");

describe("webkitShards", () => {
  it("covers every tests/browser/*.pw.ts file exactly once", async () => {
    await expect(assertShardsCoverAllFiles(root)).resolves.toBeUndefined();
  });

  it("resolves a shard to its test/browser file paths", () => {
    const files = shardFiles("1/2");
    expect(files).toEqual(WEBKIT_SHARDS[0].map((file) => path.join("tests/browser", file)));
    expect(files.every((file) => file.startsWith("tests/browser/"))).toBe(true);
  });

  it("rejects a shard count that does not match WEBKIT_SHARDS", () => {
    expect(() => shardFiles("1/3")).toThrow("PLAYWRIGHT_SHARD asked for 3");
  });

  it("keeps both shards close in file count", () => {
    const sizes = WEBKIT_SHARDS.map((files) => files.length);
    expect(Math.abs(sizes[0] - sizes[1])).toBeLessThanOrEqual(2);
  });
});
