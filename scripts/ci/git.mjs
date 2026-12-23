import { createHash } from "node:crypto";
import { run } from "./process.mjs";

export async function git(root, args, inherit = false) {
  const result = await run("git", args, { cwd: root, inherit });
  if (result.code !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed.`);
  return result.stdout.trim();
}

export async function repositoryState(root) {
  const [sha, branch, dirty] = await Promise.all([
    git(root, ["rev-parse", "HEAD"]),
    git(root, ["branch", "--show-current"]),
    git(root, ["status", "--porcelain", "--untracked-files=all"]),
  ]);
  return { sha, branch: branch || "(detached)", dirty: Boolean(dirty) };
}

export const pipelinePaths = [
  "scripts",
  ".github",
  ".githooks",
  "test",
  "deploy",
  "package.json",
  "pnpm-lock.yaml",
  "rust-toolchain.toml",
  ".node-version",
  "vite.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/build.rs",
  "src-tauri/tauri.conf.json",
  "src-tauri/tauri.macos.conf.json",
];

export async function pipelineIdentity(root, sha) {
  const listing = await git(root, ["ls-tree", "-r", sha, "--", ...pipelinePaths]);
  return createHash("sha256").update(listing).digest("hex");
}
