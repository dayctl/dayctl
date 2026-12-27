import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withOperationLock } from "./lock.mjs";
import { doctor, status } from "./commands.mjs";
import { createReleaseTag } from "./release-tag.mjs";
import { prepareRelease } from "./release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function help() {
  console.log(`Usage: ./deploy [doctor|status|release patch|release minor|release major|release tag|homebrew <tag> <tap-checkout> [--apply]|help]

doctor checks pinned tools, the macOS SDK and local machine capacity. status shows the branch, commit, remote CI result and release tags for HEAD.
release patch|minor|major prepares version files only after confirmation and a dry run; release tag requires clean main, passing migration history, successful exact-SHA CI, a new tag, and confirmation.
homebrew validates a published release and shows the cask diff for a local tap checkout (dry run by default; --apply edits the local checkout only, never pushes).
release preparation validates version metadata, the changelog and migrations; CI runs the test suites.
Day-to-day validation is 'pnpm check' (or 'pnpm check:migrations|frontend|rust|webkit' for one group) — the same commands CI runs. See docs/development.md.
Prerequisites: Node 24.24.0, pnpm 12.25.1, Rust 1.97.1, cargo-deny 0.20.2, cargo-about 0.9.3; native commands also require Xcode 27 and the aarch64-apple-darwin and x86_64-apple-darwin Rust targets.
After a failed release, rerun the same tag workflow while its draft is unpublished; never move the tag of a published release (see docs/release.md).`);
}

export async function main(args = process.argv.slice(2)) {
  const [command, subcommand] = args;
  if (!command || command === "help") return help();
  if (command === "doctor" && args.length === 1) return doctor();
  if (command === "status" && args.length === 1) return status(root);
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
  throw new Error("Invalid command. Run ./deploy help.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Deployment command failed.");
    process.exitCode = 1;
  });
}
