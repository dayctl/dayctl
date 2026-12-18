import { execFileSync } from "node:child_process";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  newCask,
  readCaskVersionAndChecksum,
  updateCaskText,
  validateGeneratedCask,
} from "./cask.mjs";

const attempts = 3;
const caskFile = "Casks/dayctl.rb";

function git(directory, args, allowFailure = false) {
  try {
    return execFileSync("git", args, {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (allowFailure) return null;
    throw error;
  }
}

async function main() {
  const tapDirectory = process.env.TAP_DIRECTORY;
  if (!tapDirectory) throw new Error("Missing Homebrew tap checkout.");
  const root = await realpath(tapDirectory);
  const worktree = await realpath(git(root, ["rev-parse", "--show-toplevel"]).trim());
  if (worktree !== root) throw new Error("Homebrew tap path is not a Git worktree root.");

  const changes = git(root, ["status", "--porcelain", "--untracked-files=all"])
    .split("\n")
    .filter(Boolean);
  if (changes.length === 0) {
    console.log("Homebrew tap already up to date; no commit needed.");
    return;
  }
  if (changes.length !== 1 || changes[0].slice(3) !== caskFile) {
    throw new Error("Homebrew checkout contains unexpected changes; refusing to commit.");
  }

  const path = resolve(root, caskFile);
  const desired = readCaskVersionAndChecksum(await readFile(path, "utf8"));
  validateGeneratedCask(await readFile(path, "utf8"), desired.version, desired.sha256);
  git(root, ["config", "user.name", "github-actions[bot]"]);
  git(root, ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    // Re-evaluate against the current remote state; a newer cask must never be overwritten.
    git(root, ["fetch", "origin", "main"]);
    git(root, ["reset", "--hard", "FETCH_HEAD"]);
    const remote = git(root, ["show", `HEAD:${caskFile}`], true);
    const result =
      remote === null
        ? { source: newCask(desired.version, desired.sha256), changed: true }
        : updateCaskText(remote, desired.version, desired.sha256);
    if (!result.changed) {
      console.log(`Homebrew tap already serves ${desired.version}; no commit needed.`);
      return;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, result.source);
    git(root, ["add", "--", caskFile]);
    git(root, ["commit", "-m", `Update dayctl cask to ${desired.version}`]);
    try {
      git(root, ["push", "origin", "HEAD:main"]);
      console.log(`Updated Homebrew tap cask to ${desired.version}.`);
      return;
    } catch {
      console.warn(
        `Homebrew tap push rejected (attempt ${attempt}/${attempts}); rechecking remote.`,
      );
    }
  }
  throw new Error("Homebrew tap push failed after retries; no force push was attempted.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`Homebrew tap commit failed: ${error.message}`);
    process.exitCode = 1;
  }
}

export { main as commitCaskUpdate };
