import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import path from "node:path";
import { run } from "./process.mjs";
import { git, repositoryState } from "./git.mjs";
import { requireRemoteCi } from "./release.mjs";
import { runMigrationHistoryCheck } from "./migrations.mjs";
import { expectedNode, expectedPnpm, expectedRust } from "./environment.mjs";
import { pipelineIdentity } from "./git.mjs";
import { verificationDirectory } from "./verification.mjs";

async function confirm(question) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return await prompt.question(question);
  } finally {
    prompt.close();
  }
}

async function recordsFor(sha) {
  const { readdir, readFile } = await import("node:fs/promises");
  const directory = verificationDirectory();
  const files = await readdir(directory).catch(() => []);
  return Promise.all(
    files
      .filter((file) => file.startsWith(`${sha}-`))
      .map((file) => readFile(path.join(directory, file), "utf8").then(JSON.parse)),
  );
}

export async function createReleaseTag(root, interactive = stdin.isTTY) {
  if (!interactive) throw new Error("Release tag creation requires an interactive terminal.");
  const state = await repositoryState(root);
  if (state.dirty || state.branch !== "main")
    throw new Error("Tagging requires clean main checkout.");
  const version = JSON.parse(
    await (await import("node:fs/promises")).readFile(path.join(root, "package.json"), "utf8"),
  ).version;
  const notes = await run("node", ["scripts/release/validate-release.mjs", `v${version}`], {
    cwd: root,
  });
  if (notes.code !== 0) throw new Error("Release metadata validation failed.");
  await runMigrationHistoryCheck(root, { release: `v${version}` });
  const [recordFiles, identity] = await Promise.all([
    recordsFor(state.sha),
    pipelineIdentity(root, state.sha),
  ]);
  if (
    !recordFiles.some(
      (record) =>
        record.profile === "release-equivalent" &&
        record.successful &&
        record.pipelineIdentity === identity &&
        record.toolchain?.[0] === expectedNode &&
        record.toolchain?.[1] === expectedPnpm &&
        record.toolchain?.[2]?.startsWith(expectedRust) &&
        record.toolchain?.[3]?.endsWith("0.20.2") &&
        record.toolchain?.[4]?.endsWith("0.9.3"),
    )
  )
    throw new Error("Run ./deploy build for this exact commit and pipeline first.");
  await requireRemoteCi(root, state.sha);
  const localTag = await run("git", ["show-ref", "--verify", "--quiet", `refs/tags/v${version}`], {
    cwd: root,
    inherit: false,
  });
  if (localTag.code === 0) throw new Error(`Release tag v${version} already exists locally.`);
  const existing = await run(
    "git",
    ["ls-remote", "--exit-code", "--tags", "origin", `refs/tags/v${version}`],
    { cwd: root, inherit: false },
  );
  if (existing.code === 0) throw new Error(`Release tag v${version} already exists remotely.`);
  if (existing.code !== 2)
    throw new Error("Remote tag status unavailable; refusing to create a release tag.");
  const answer = await confirm(`Create and push annotated v${version} for ${state.sha}? [y/N] `);
  if (!/^y(es)?$/i.test(answer.trim())) return;
  const current = await repositoryState(root);
  if (current.sha !== state.sha || current.dirty || current.branch !== "main")
    throw new Error("Repository changed during tag approval.");
  await git(root, ["tag", "-a", `v${version}`, state.sha, "-m", `dayctl v${version}`], true);
  await git(root, ["push", "origin", `refs/tags/v${version}:refs/tags/v${version}`], true);
}
