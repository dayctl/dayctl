import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withOperationLock } from "./lock.mjs";
import { doctor, status } from "./commands.mjs";
import { createReleaseTag } from "./release-tag.mjs";
import { prepareRelease } from "./release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function help() {
  console.log(`Usage: ./deploy <command>

Release, in order:
  release patch|minor|major   Prepare version files after a dry run and confirmation.
  release tag                 Tag clean main after its CI succeeded, then push the tag.
  release local               Build, sign, upload and verify a draft on this Mac. Run it again to resume.
  release publish             Verify the draft again and publish it after confirmation.

Other:
  doctor                      Check pinned tools, Xcode, Rust targets and disk space.
  status                      Show the branch, commit, CI result and release tags.
  homebrew <tag> <tap> [--apply]
                              Show the cask change for a published release. Never pushes.
  help                        Show this text.

If this Mac cannot build, start the GitHub fallback: gh workflow run release.yml --ref <tag>
Never move the tag of a published release. See docs/release.md.`);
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
  if (command === "release" && ["local", "publish"].includes(subcommand) && args.length === 2) {
    const action =
      subcommand === "local"
        ? (await import("../release/localRelease.mjs")).releaseLocal
        : (await import("../release/localPublish.mjs")).releasePublish;
    return withOperationLock(root, () => action(root));
  }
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
