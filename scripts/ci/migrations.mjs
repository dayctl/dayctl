import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const directory = "src-tauri/migrations";
const migrationFile = /^\d{4}_[a-z0-9_]+\.sql$/;
const releaseTag = /^v\d+\.\d+\.\d+$/;

// The newest published release when protection was introduced. Pinning its commit keeps a
// moved or missing tag, or a manifest edited together with a migration, from passing.
export const baseline = { tag: "v0.1.8", commit: "1293a4095a31eafa737d3f45a1054a3d26c99aec" };

async function git(root, args, encoding = "utf8") {
  const { stdout } = await execute("git", args, {
    cwd: root,
    encoding,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

const migrationNames = async (root) =>
  (await readdir(path.join(root, directory))).filter((name) => name.endsWith(".sql")).sort();

async function releaseTags(root) {
  const listed = await git(root, ["tag", "--list", "v*", "--sort=v:refname"]);
  return listed.split("\n").filter((tag) => releaseTag.test(tag));
}

async function publishedMigrations(root, tags) {
  const published = new Map();
  for (const tag of tags) {
    const listed = await git(root, ["ls-tree", "--name-only", tag, "--", `${directory}/`]);
    for (const location of listed.split("\n").filter((item) => item.endsWith(".sql"))) {
      const name = path.posix.basename(location);
      const sha256 = digest(await git(root, ["show", `${tag}:${location}`], "buffer"));
      const known = published.get(name);
      if (!known) published.set(name, { release: tag, hashes: new Set([sha256]) });
      else known.hashes.add(sha256);
    }
  }
  return published;
}

async function readManifest(root) {
  const manifest = JSON.parse(await readFile(path.join(root, directory, "published.json"), "utf8"));
  return Array.isArray(manifest.entries) ? manifest.entries : [];
}

export async function checkMigrationHistory(root, { anchor = baseline, release } = {}) {
  const problems = [];
  const tags = await releaseTags(root);
  const anchored = await git(root, ["rev-parse", `${anchor.tag}^{commit}`]).catch(() => "");
  if (anchored.trim() !== anchor.commit)
    problems.push(
      `Release tag ${anchor.tag} is missing or moved; fetch all tags and do not rewrite it.`,
    );

  const entries = await readManifest(root);
  const published = await publishedMigrations(root, tags);
  const listed = new Map();
  for (const [index, entry] of entries.entries()) {
    const number = String(index + 1).padStart(4, "0");
    if (!migrationFile.test(entry.file) || !entry.file.startsWith(`${number}_`)) {
      problems.push(`Manifest entry ${index + 1} must be migration ${number}, in order.`);
      continue;
    }
    listed.set(entry.file, entry);
    const current = await readFile(path.join(root, directory, entry.file)).catch(() => null);
    if (!current) problems.push(`Listed migration ${entry.file} was removed or renamed.`);
    else if (digest(current) !== entry.sha256)
      problems.push(`Listed migration ${entry.file} was modified.`);
    const original = published.get(entry.file);
    if (original) {
      if (entry.release !== original.release)
        problems.push(`${entry.file} was published by ${original.release}, not ${entry.release}.`);
      if (original.hashes.size > 1 || !original.hashes.has(entry.sha256))
        problems.push(`${entry.file} differs from the published release.`);
    } else if (!releaseTag.test(entry.release) || tags.includes(entry.release)) {
      problems.push(`${entry.file} names a release that did not publish it.`);
    }
  }
  for (const name of published.keys())
    if (!listed.has(name))
      problems.push(`Published migration ${name} is missing from the manifest.`);

  const names = await migrationNames(root);
  names.forEach((name, index) => {
    if (!name.startsWith(`${String(index + 1).padStart(4, "0")}_`))
      problems.push(`Migration numbers must be unique and contiguous; found ${name}.`);
    if (release && !published.has(name) && listed.get(name)?.release !== release)
      problems.push(`${name} must be listed for ${release} before it is released.`);
  });
  return problems;
}

export async function recordMigrations(root, release) {
  const published = await publishedMigrations(root, await releaseTags(root).catch(() => []));
  const kept = (await readManifest(root)).filter((entry) => published.has(entry.file));
  const added = [];
  for (const name of await migrationNames(root))
    if (!published.has(name))
      added.push({
        file: name,
        sha256: digest(await readFile(path.join(root, directory, name))),
        release,
      });
  const entries = [...kept, ...added];
  await writeFile(
    path.join(root, directory, "published.json"),
    `${JSON.stringify({ entries }, null, 2)}\n`,
  );
}

export async function runMigrationHistoryCheck(root, options) {
  const problems = await checkMigrationHistory(root, options);
  if (problems.length) throw new Error(`Migration history check failed:\n${problems.join("\n")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrationHistoryCheck(process.cwd());
  console.log("Migration history check passed.");
}
