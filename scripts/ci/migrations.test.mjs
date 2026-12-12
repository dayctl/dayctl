import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkMigrationHistory, recordMigrations } from "./migrations.mjs";

const directory = "src-tauri/migrations";
const roots = [];
const first = "0001_first.sql";
const second = "0002_second.sql";

const git = (root, ...args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd: root,
    encoding: "utf8",
  }).trim();

const write = (root, name, content) => writeFile(path.join(root, directory, name), content);
const manifestPath = (root) => path.join(root, directory, "published.json");
const manifest = async (root) => JSON.parse(await readFile(manifestPath(root), "utf8")).entries;
const save = (root, entries) => writeFile(manifestPath(root), JSON.stringify({ entries }));
const hash = (content) => createHash("sha256").update(content).digest("hex");

async function repository() {
  const root = await mkdtemp(path.join(os.tmpdir(), "yellowey-migrations-"));
  roots.push(root);
  await mkdir(path.join(root, directory), { recursive: true });
  git(root, "init", "-q");
  await write(root, first, "SELECT 1;\n");
  await write(root, second, "SELECT 2;\n");
  await save(root, []);
  await recordMigrations(root, "v1.0.0");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "release");
  git(root, "tag", "v1.0.0");
  const anchor = { tag: "v1.0.0", commit: git(root, "rev-parse", "HEAD") };
  return { root, check: (options) => checkMigrationHistory(root, { anchor, ...options }) };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("migration history", () => {
  it("accepts released migrations and appended ones", async () => {
    const { root, check } = await repository();
    expect(await check()).toEqual([]);
    await write(root, "0003_third.sql", "SELECT 3;\n");
    expect(await check()).toEqual([]);
    expect(await check({ release: "v1.1.0" })).toEqual([
      "0003_third.sql must be listed for v1.1.0 before it is released.",
    ]);
    await recordMigrations(root, "v1.1.0");
    expect(await check({ release: "v1.1.0" })).toEqual([]);
  });

  it("rejects an empty or truncated manifest", async () => {
    const { root, check } = await repository();
    const entries = await manifest(root);
    for (const kept of [[], entries.slice(0, 1)]) {
      await save(root, kept);
      expect(await check()).toContain(
        `Published migration ${second} is missing from the manifest.`,
      );
    }
  });

  it("rejects a removed final migration even when the manifest drops it too", async () => {
    const { root, check } = await repository();
    await rm(path.join(root, directory, second));
    await save(root, (await manifest(root)).slice(0, 1));
    expect(await check()).toEqual([`Published migration ${second} is missing from the manifest.`]);
  });

  it("rejects a modified migration with a replaced hash and release", async () => {
    const { root, check } = await repository();
    await write(root, second, "SELECT 20;\n");
    const [kept, changed] = await manifest(root);
    await save(root, [kept, { ...changed, sha256: hash("SELECT 20;\n"), release: "v9.0.0" }]);
    expect(await check()).toEqual([
      `${second} was published by v1.0.0, not v9.0.0.`,
      `${second} differs from the published release.`,
    ]);
  });

  it("rejects duplicate, reordered and invalid entries", async () => {
    const { root, check } = await repository();
    const [one, two] = await manifest(root);
    for (const entries of [
      [one, one, two],
      [two, one],
      [one, { ...two, file: "../0002_second.sql" }],
    ]) {
      await save(root, entries);
      expect(await check()).toContainEqual(expect.stringContaining("Manifest entry"));
    }
  });

  it("rejects a reused number and a moved or missing anchor tag", async () => {
    const { root, check } = await repository();
    await write(root, "0002_replacement.sql", "SELECT 1;\n");
    expect(await check()).toContainEqual(expect.stringContaining("unique and contiguous"));
    git(root, "tag", "-d", "v1.0.0");
    expect(await check()).toContainEqual(expect.stringContaining("missing or moved"));
  });
});
