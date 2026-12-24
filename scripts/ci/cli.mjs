import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { git, repositoryState } from "./git.mjs";
import { executePipeline } from "./pipeline.mjs";
import { withOperationLock } from "./lock.mjs";
import { hooks, status, doctor } from "./commands.mjs";
import { createReleaseTag } from "./release-tag.mjs";
import { prepareRelease } from "./release.mjs";
import { parseRefUpdates, verifyPushedRefs } from "./hook.mjs";
import { licenseToolsFingerprint, toolchainFingerprint } from "./cache.mjs";
import { ensureCargoTools } from "./tools.mjs";
import { assertAggregate } from "./aggregate.mjs";
import { diagnoseRun } from "./runnerDiagnostics.mjs";
import { testCommand, validate } from "./testCommand.mjs";
import { runPlanCommand } from "./planCommand.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function deploy() {
  const state = await repositoryState(root);
  if (state.dirty) throw new Error("Push requires a clean tracked and untracked working tree.");
  if (state.branch === "(detached)") throw new Error("Push requires a named branch.");
  if (!process.stdin.isTTY)
    throw new Error("Deploy push requires an interactive terminal; run ./deploy build first.");
  await validate(root, "release-equivalent", "release", {});
  if (process.exitCode) return;
  const current = await repositoryState(root);
  if (current.sha !== state.sha || current.branch !== state.branch || current.dirty)
    throw new Error("Repository changed after validation; refusing push.");
  const remote = await git(root, ["remote", "get-url", "origin"]);
  const destination = `origin ${state.sha}:refs/heads/${state.branch}`;
  console.log(
    `Validated commit: ${state.sha}\nBranch: ${state.branch}\nDestination: ${destination}\nRemote: ${remote}`,
  );
  const { createInterface } = await import("node:readline/promises");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let answer;
  try {
    answer = await prompt.question("Push this exact commit? [y/N] ");
  } finally {
    prompt.close();
  }
  if (!/^y(es)?$/i.test(answer.trim())) return;
  const revalidated = await repositoryState(root);
  if (revalidated.sha !== state.sha || revalidated.branch !== state.branch || revalidated.dirty)
    throw new Error("Repository changed during approval.");
  await git(root, ["push", "origin", `${state.sha}:refs/heads/${state.branch}`], true);
}

function help() {
  console.log(`Usage: ./deploy [doctor|check|build|status|hooks install|hooks uninstall|release patch|release minor|release major|release tag|homebrew <tag> <tap-checkout> [--apply]|help]

doctor checks pinned tools and macOS SDK. check validates committed HEAD in a temporary detached worktree. check reuses a local cache; build starts empty and also creates and verifies separate unsigned Apple Silicon and Intel .app and DMG under ignored artifacts/<sha>/<aarch64|x64>/. No push or publish. check and build delegate to ./test ci and ./test release, the same validation engine used by ./test's interactive menu, quick, stress, report and doctor profiles; see ./test help.
No arguments run build, then show exact SHA and branch and ask before pushing. Push requires clean tree and interactive approval. release patch|minor|major prepares version files only after confirmation; release tag requires clean main, local release-equivalent validation, successful exact-SHA CI, a new tag, and confirmation. homebrew validates a published release and shows the cask diff for a local tap checkout (dry run by default; --apply edits the local checkout only, never pushes). hooks install sets core.hooksPath only when safe; hooks uninstall removes only dayctl's setting. Git hooks are bypassable; remote CI remains required.
Prerequisites: Node 24.24.0, pnpm 12.25.1, Rust 1.97.1, cargo-deny 0.20.2, cargo-about 0.9.3; native commands also require Xcode 27 and the aarch64-apple-darwin and x86_64-apple-darwin Rust targets. pnpm tauri dev builds only the host architecture. After a failed release, rerun the same tag workflow while its draft is unpublished; never move a tag (see docs/release.md). Validation is read-only except temporary worktrees, caches, validation records, and ignored build artifacts. Failures stop later mutation.`);
}

export async function main(args = process.argv.slice(2)) {
  const [command, subcommand] = args;
  if (command === "help" && args.length === 1) return help();
  if (!command) return deploy();
  if (command === "doctor" && args.length === 1) return doctor();
  if (command === "check" && args.length === 1) return validate(root, "checks", "ci", {});
  if (command === "build" && args.length === 1)
    return validate(root, "release-equivalent", "release", {});
  if (command === "test") return testCommand(root, subcommand, args.slice(2));
  if (command === "status" && args.length === 1) return status(root);
  if (command === "hooks" && args.length === 2) return hooks(root, subcommand);
  if (
    command === "release" &&
    ["patch", "minor", "major"].includes(subcommand) &&
    args.length === 2
  )
    return withOperationLock(root, () => prepareRelease(root, subcommand));
  if (command === "release" && subcommand === "tag" && args.length === 2)
    return withOperationLock(root, () => createReleaseTag(root));
  if (
    command === "homebrew" &&
    [3, 4].includes(args.length) &&
    (args[3] ?? "--apply") === "--apply"
  ) {
    const [, tag, tap, apply] = args;
    const run = spawnSync(
      process.execPath,
      [
        path.join(root, "scripts/homebrew/update.mjs"),
        "--tag",
        tag,
        "--tap",
        tap,
        ...(apply ? [] : ["--dry-run"]),
      ],
      { stdio: "inherit" },
    );
    if (run.status !== 0) process.exitCode = run.status ?? 1;
    return;
  }
  if (command === "pipeline" && [2, 3].includes(args.length))
    return executePipeline(process.cwd(), subcommand, process.env, args[2]);
  if (command === "tools" && args.length === 1) return ensureCargoTools();
  if (command === "cache-key" && args.length === 1)
    return console.log(
      `fingerprint=${await toolchainFingerprint()}\nlicense_fingerprint=${await licenseToolsFingerprint()}`,
    );
  if (command === "aggregate" && args.length === 1)
    return assertAggregate(process.env.NEEDS, process.env.PLAN);
  if (command === "plan" && args.length === 1) {
    await runPlanCommand(root, process.env);
    return;
  }
  if (command === "diagnose-run" && args.length === 1) {
    const [owner, repo] = (process.env.GITHUB_REPOSITORY || "").split("/");
    const lines = await diagnoseRun({
      owner,
      repo,
      runId: process.env.GITHUB_RUN_ID,
      token: process.env.GH_TOKEN,
    });
    for (const line of lines) console.log(line);
    return;
  }
  if (command === "hook-check" && args.length === 1) {
    const input = await new Promise((resolve) => {
      let value = "";
      process.stdin.setEncoding("utf8").on("data", (part) => (value += part));
      process.stdin.on("end", () => resolve(value));
    });
    return verifyPushedRefs(process.cwd(), parseRefUpdates(input));
  }
  throw new Error("Invalid command. Run ./deploy help.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Deployment command failed.");
    process.exitCode = 1;
  });
}
