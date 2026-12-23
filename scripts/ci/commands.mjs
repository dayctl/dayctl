import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git, repositoryState } from "./git.mjs";
import { run } from "./process.mjs";
import { findVerification } from "./verification.mjs";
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
  for (const line of await describeCapacity()) console.log(line);
  if (result.failures.length) {
    for (const failure of result.failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else console.log("Doctor passed.");
}

export function saturation(load, cpus) {
  return cpus > 0 ? load / cpus : 0;
}

export async function describeCapacity({ exec = run, load = os.loadavg()[0] } = {}) {
  const cpus = os.cpus().length;
  const ratio = saturation(load, cpus);
  const lines = [
    `CPU cores: ${cpus}`,
    `Memory: ${Math.round(os.totalmem() / 1e9)} GB total, ${Math.round(os.freemem() / 1e9)} GB free`,
    `Load average (1m): ${load.toFixed(2)} over ${cpus} cores (${Math.round(ratio * 100)}% subscribed)`,
  ];
  if (ratio > 1)
    lines.push(
      "- Oversubscribed. Timings and flaky-test results measured now are not trustworthy.",
    );
  const running = await exec("pgrep", ["-f", "playwright|vitest"], { inherit: false }).catch(
    () => null,
  );
  const conflicting = running?.stdout?.trim().split("\n").filter(Boolean).length ?? 0;
  if (conflicting) lines.push(`- ${conflicting} Playwright or Vitest processes already running.`);
  const caches = await exec("du", ["-sh", path.join(os.homedir(), ".cache/dayctl")], {
    inherit: false,
  }).catch(() => null);
  if (caches?.code === 0) lines.push(`dayctl caches: ${caches.stdout.trim().split(/\s+/)[0]}`);
  return lines;
}

export async function status(root) {
  const state = await repositoryState(root);
  const packageJson = JSON.parse(await readFile(`${root}/package.json`, "utf8"));
  const local = await findVerification(root, state.sha).catch(() => null);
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
