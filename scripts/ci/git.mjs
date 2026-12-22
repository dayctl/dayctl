import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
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

export const pipelineFiles = [
  "package.json",
  "pnpm-lock.yaml",
  "rust-toolchain.toml",
  ".node-version",
  ".githooks/pre-push",
  ".github/workflows/ci.yml",
  ".github/workflows/release.yml",
  ".github/workflows/homebrew.yml",
  ".github/actions/setup/action.yml",
  ".github/actions/rust/action.yml",
  "scripts/ci/cli.mjs",
  "scripts/ci/pipeline.mjs",
  "scripts/ci/migrations.mjs",
  "scripts/ci/environment.mjs",
  "scripts/ci/process.mjs",
  "scripts/ci/git.mjs",
  "scripts/ci/workspace.mjs",
  "scripts/ci/artifacts.mjs",
  "scripts/ci/verification.mjs",
  "scripts/ci/release.mjs",
  "scripts/ci/validate-tag.mjs",
  "scripts/ci/require-ci.mjs",
  "scripts/ci/commands.mjs",
  "scripts/ci/lock.mjs",
  "scripts/ci/preflight.mjs",
  "scripts/ci/hook.mjs",
  "scripts/ci/release-tag.mjs",
  "scripts/ci/cache.mjs",
  "scripts/ci/tools.mjs",
  "scripts/ci/aggregate.mjs",
  "vite.config.ts",
  "playwright.config.ts",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/build.rs",
  "src-tauri/tauri.conf.json",
  "scripts/licenses/generate-all.mjs",
  "scripts/licenses/generate-node.mjs",
  "scripts/licenses/check.mjs",
  "scripts/release/prepare.mjs",
  "scripts/release/validate-release.mjs",
  "scripts/release/verify-release.mjs",
  "scripts/release/updaterSignature.mjs",
  "scripts/release/macosArtifacts.mjs",
  "scripts/release/splitUpdaterMetadata.mjs",
  "scripts/release/updaterMetadata.mjs",
  "scripts/release/tarArchive.mjs",
  "scripts/release/verifyMacOSApp.mjs",
  "scripts/release/provenance.mjs",
  "scripts/release/collectArtifacts.mjs",
  "scripts/release/bridgeArtifact.mjs",
  "scripts/release/githubReleases.mjs",
  "scripts/release/publishDraft.mjs",
  "scripts/ci/nativeBuild.mjs",
  "src-tauri/tauri.macos.conf.json",
];

export async function pipelineIdentity(root, sha = null) {
  const hash = createHash("sha256");
  for (const file of pipelineFiles) {
    let contents;
    if (sha) {
      const result = await run("git", ["show", `${sha}:${file}`], { cwd: root, inherit: false });
      if (result.code !== 0) throw new Error(`Pipeline file missing from ${sha}: ${file}`);
      contents = result.stdout;
    } else contents = await readFile(path.join(root, file));
    hash.update(file).update(contents);
  }
  return hash.digest("hex");
}
