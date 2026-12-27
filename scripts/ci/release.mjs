import { stdin } from "node:process";
import { run } from "./process.mjs";
import { git, repositoryState } from "./git.mjs";
import { confirm } from "./prompt.mjs";

export async function prepareRelease(root, part, interactive = stdin.isTTY) {
  if (!interactive) throw new Error("Release preparation requires an interactive terminal.");
  const state = await repositoryState(root);
  if (state.dirty) throw new Error("Release preparation requires a clean working tree.");
  if (state.branch !== "main") throw new Error("Release preparation must start from main.");
  await git(root, ["fetch", "origin", "--tags"]);
  if ((await git(root, ["rev-parse", "origin/main"])) !== state.sha)
    throw new Error("Local main must match origin/main before release preparation.");
  const dryRun = await run("node", ["scripts/release/prepare.mjs", part, "--dry-run"], {
    cwd: root,
    inherit: false,
  });
  if (dryRun.code !== 0) throw new Error(dryRun.stderr || "Release dry-run failed.");
  const details = dryRun.stdout;
  console.log(details);
  if (!(await confirm("Modify the listed release files? [y/N] "))) return;
  const result = await run("node", ["scripts/release/prepare.mjs", part], { cwd: root });
  if (result.code !== 0)
    throw new Error("Release preparation failed and reverted its version-file changes.");
  console.log(
    "Review the prepared files, merge them through a pull request, then run ./deploy release tag once CI on main succeeds.",
  );
}

export async function requireRemoteCi(root, sha) {
  const result = await remoteCiStatus(root, sha, true);
  if (result.state === "pending")
    throw new Error(`${result.message} Wait for it to succeed, then run this step again.`);
  if (result.state !== "success") throw new Error(result.message);
}

export async function githubRepository(root) {
  const remote = await git(root, ["remote", "get-url", "origin"]).catch(() => "");
  return /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/.exec(remote)?.[1];
}

export async function requireUnpublishedRelease(root, tag) {
  const repository = await githubRepository(root);
  if (!repository) throw new Error("Release verification requires a GitHub origin.");
  const result = await run("gh", ["api", `repos/${repository}/releases/tags/${tag}`], {
    cwd: root,
    inherit: false,
  });
  if (result.code === 0) {
    let release;
    try {
      release = JSON.parse(result.stdout);
    } catch {
      throw new Error("GitHub release status unreadable; refusing to build.");
    }
    if (release.tag_name !== tag)
      throw new Error("GitHub returned a release for a different tag; refusing to build.");
    if (release.draft === true) return;
    if (release.draft === false)
      throw new Error(`Release ${tag} is already published; published releases are immutable.`);
    throw new Error("GitHub release status unreadable; refusing to build.");
  }
  if (!/HTTP 404/.test(result.stderr))
    throw new Error("GitHub release status unavailable; refusing to build.");
}

export async function releaseRuns(root, tag, sha) {
  const repository = await githubRepository(root);
  const endpoint = `repos/${repository}/actions/workflows/release.yml/runs?head_sha=${sha}&per_page=100`;
  const result = await run("gh", ["api", endpoint], { cwd: root, inherit: false });
  let runs;
  try {
    if (result.code !== 0) throw new Error(result.stderr);
    runs = JSON.parse(result.stdout).workflow_runs.filter(
      (item) =>
        item.head_sha === sha &&
        item.head_branch === tag &&
        item.head_repository?.full_name === repository,
    );
  } catch {
    throw new Error("GitHub release runs unavailable; refusing to continue.");
  }
  if (runs.some((item) => item.status !== "completed"))
    throw new Error(`A GitHub release run for ${tag} is active; wait for it or cancel it first.`);
  runs.sort((left, right) => right.run_number - left.run_number);
  return runs.map((item) => ({
    runId: String(item.id),
    runAttempt: item.run_attempt,
    conclusion: item.conclusion,
  }));
}

export async function remoteCiStatus(root, sha, release = false) {
  const repository = await githubRepository(root);
  if (!repository)
    return { state: "unknown", message: "Remote CI verification requires a GitHub origin." };
  const endpoint = `repos/${repository}/actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=100`;
  const result = await run("gh", ["api", endpoint], { cwd: root, inherit: false });
  if (result.code !== 0)
    return {
      state: "unknown",
      message: "GitHub CI status unavailable; authenticate gh and retry.",
    };
  let runs;
  try {
    runs = JSON.parse(result.stdout).workflow_runs.filter(
      (item) =>
        item.head_sha === sha &&
        (!release || (item.event === "push" && item.head_branch === "main")),
    );
  } catch {
    return { state: "unknown", message: "GitHub returned an unreadable CI status response." };
  }
  if (!runs.length) return { state: "unknown", message: `No exact-SHA CI run found for ${sha}.` };
  const latest = runs.sort((left, right) => right.run_number - left.run_number)[0];
  const state = latest.status === "completed" ? latest.conclusion : "pending";
  return { state, message: `${state} for exact commit ${sha}.` };
}
