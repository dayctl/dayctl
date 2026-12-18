import { readFile, readdir } from "node:fs/promises";
import { git, pipelineIdentity, repositoryState } from "./git.mjs";
import { run } from "./process.mjs";
import { verificationDirectory } from "./verification.mjs";
import { inspectEnvironment } from "./environment.mjs";

export async function doctor() {
  const result = await inspectEnvironment({ native: true });
  for (const [label, command, args] of [
    ["cargo-deny 0.20.2", "cargo", ["deny", "--version"]],
    ["cargo-about 0.9.3", "cargo", ["about", "--version"]],
    ["GitHub CLI", "gh", ["--version"]],
  ]) {
    const tool = await run(command, args, { inherit: false });
    console.log(`${label}: ${tool.code === 0 ? tool.stdout.trim() : "missing"}`);
  }
  console.log(`Available disk: ${result.availableGb ?? "unknown"} GB`);
  if (result.failures.length) {
    for (const failure of result.failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else console.log("Doctor passed.");
}

export async function status(root) {
  const state = await repositoryState(root);
  const packageJson = JSON.parse(await readFile(`${root}/package.json`, "utf8"));
  const files = await readdir(verificationDirectory()).catch(() => []);
  const identity = await pipelineIdentity(root, state.sha).catch(() => null);
  const matches = [];
  for (const file of files.filter(
    (entry) => entry.startsWith(`${state.sha}-`) && entry.endsWith(".json"),
  )) {
    const record = JSON.parse(await readFile(`${verificationDirectory()}/${file}`, "utf8"));
    if (record.successful && record.pipelineIdentity === identity && record.sha === state.sha)
      matches.push(record);
  }
  const local = matches.sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  console.log(
    `Branch: ${state.branch}\nCommit: ${state.sha}\nWorking tree: ${state.dirty ? "dirty" : "clean"}\nVersion: ${packageJson.version}`,
  );
  console.log(
    `Local validation: ${local ? `${local.profile} ${local.completedAt} (matches HEAD)` : "none for HEAD"}`,
  );
  let remote = "unknown (GitHub CLI unavailable or unauthenticated)";
  const gh = await run("gh", ["auth", "status"], { cwd: root, inherit: false });
  if (gh.code === 0) {
    const result = await (await import("./release.mjs")).remoteCiStatus(root, state.sha);
    remote =
      result.state === "unknown"
        ? `unknown (${result.message})`
        : `${result.state}: ${result.message}`;
  }
  console.log(`Remote CI: ${remote}`);
  const localTags = await git(root, ["tag", "--points-at", state.sha]).catch(() => "");
  const remoteTags = await run("git", ["ls-remote", "--tags", "origin"], {
    cwd: root,
    inherit: false,
  });
  console.log(
    `Release tags at HEAD: ${localTags || "none locally"}\nRemote release tags: ${remoteTags.code === 0 ? remoteTags.stdout.trim() || "none" : "unknown"}`,
  );
}

export async function hooks(root, action) {
  const current = await run("git", ["config", "--local", "--get", "core.hooksPath"], {
    cwd: root,
    inherit: false,
  });
  const effective = await run("git", ["config", "--get", "core.hooksPath"], {
    cwd: root,
    inherit: false,
  });
  if (action === "install") {
    if (effective.code === 0 && effective.stdout.trim() !== ".githooks")
      throw new Error(
        `Custom core.hooksPath is ${effective.stdout.trim()}; refusing to overwrite it.`,
      );
    if (current.code !== 0)
      await git(root, ["config", "--local", "core.hooksPath", ".githooks"], true);
    console.log("dayctl hooks installed.");
  } else if (action === "uninstall") {
    if (current.stdout.trim() === ".githooks")
      await git(root, ["config", "--local", "--unset", "core.hooksPath"], true);
    console.log("dayctl hooks removed.");
  } else throw new Error("Usage: ./deploy hooks install|uninstall");
}
