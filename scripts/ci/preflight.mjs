import { existsSync } from "node:fs";
import { cp, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { verifyNativeArtifacts } from "./artifacts.mjs";
import { withPreflightCache } from "./cache.mjs";
import { cleanEnvironment, inspectEnvironment } from "./environment.mjs";
import { repositoryState } from "./git.mjs";
import { localBuildStages, writeLocalBuildConfig } from "./nativeBuild.mjs";
import { STAGE_TIMEOUT_MS } from "./pipeline.mjs";
import { captureOutput, run } from "./process.mjs";
import { stage } from "./stage.mjs";
import { ensureCargoTools } from "./tools.mjs";
import { findVerification, revokeVerification, writeVerification } from "./verification.mjs";
import { withWorktree } from "./workspace.mjs";

export class BlockedError extends Error {}
export class TimeoutError extends Error {}

async function command(executable, args, options, message) {
  const result = await run(executable, args, { timeout: STAGE_TIMEOUT_MS, ...options });
  if (result.code !== 0) throw new Error(message);
}

export async function inCheckout(root, profile, callback, { print = console.log } = {}) {
  const target = await repositoryState(root);
  print(`Target commit: ${target.sha}; uncommitted changes ${target.dirty ? "excluded" : "none"}.`);
  const doctor = await inspectEnvironment({
    native: profile === "release-equivalent",
    licenseTools: false,
  });
  if (doctor.failures.length) throw new BlockedError(doctor.failures.join("\n"));
  return withPreflightCache(profile, (cache) =>
    withWorktree(root, target.sha, async ({ temp, worktree }) => {
      const env = cleanEnvironment(temp, cache);
      await stage(
        "Locked dependencies",
        () =>
          command(
            "pnpm",
            [
              "install",
              "--frozen-lockfile",
              "--store-dir",
              env.PNPM_STORE_DIR,
              "--cache-dir",
              env.PNPM_CACHE_DIR,
            ],
            { cwd: worktree, env },
            "Frozen dependency installation failed.",
          ),
        print,
      );
      return callback({ temp, worktree, env, cache, target });
    }),
  );
}

async function workflowValidation(worktree, env, print) {
  const available = await run("actionlint", ["--version"], { env, inherit: false }).then(
    (result) => result.code === 0,
    () => false,
  );
  if (!available) return print("[BLOCKED] Workflow validation (actionlint not installed)");
  await stage(
    "Workflow validation",
    () => command("actionlint", [], { cwd: worktree, env }, "actionlint failed."),
    print,
  );
}

export async function isolated(root, profile, { print = console.log, force = false } = {}) {
  const { sha } = await repositoryState(root);
  if (profile === "checks" && !force && (await findVerification(root, sha))) {
    print(`Reusing the successful validation record for ${sha}. Pass --force to run again.`);
    return;
  }
  await revokeVerification(sha);
  const passed = [];
  const record = (line) => {
    const match = /^\[PASS\] (.+) \([\d.]+s\)$/.exec(line);
    if (match) passed.push(match[1]);
    print(line);
  };
  const previous = captureOutput(record);
  const validate = inCheckout(
    root,
    profile,
    async ({ temp, worktree, env, cache, target }) => {
      await stage("Pinned license tools", () => ensureCargoTools(env, { cwd: worktree }), record);
      if (cache && existsSync(env.CARGO_TARGET_DIR))
        await stage(
          "Discard cached workspace build",
          () =>
            command(
              "cargo",
              ["clean", "--locked", "--manifest-path", "src-tauri/Cargo.toml", "-p", "dayctl"],
              { cwd: worktree, env },
              "Discarding the cached workspace build failed.",
            ),
          record,
        );
      await workflowValidation(worktree, env, record);
      const shared = await run("pnpm", ["check"], { cwd: worktree, env });
      if (shared.code !== 0) throw new Error("Shared checks pipeline failed.");
      if (profile === "release-equivalent") {
        const config = await writeLocalBuildConfig(path.join(temp, "tauri-local.json"));
        for (const [name, action] of localBuildStages({ config, cwd: worktree, env }))
          await stage(name, action, record);
        await stage(
          "Artifact verification",
          async () => {
            const manifest = JSON.parse(
              await readFile(path.join(worktree, "package.json"), "utf8"),
            );
            const artifacts = await verifyNativeArtifacts(
              worktree,
              manifest.version,
              env.CARGO_TARGET_DIR,
            );
            const retained = path.join(root, "artifacts", target.sha);
            for (const { suffix, bundle } of artifacts) {
              const destination = path.join(retained, suffix);
              await mkdir(destination, { recursive: true });
              await cp(bundle, destination, { recursive: true });
            }
            record(`Unsigned local artifacts retained: ${retained}`);
          },
          record,
        );
      }
      record("[REMOTE] Dependency review");
      record("[BLOCKED] Native runtime validation (no verified data and Keychain isolation)");
      if ((await repositoryState(root)).sha !== target.sha)
        throw new Error("HEAD changed during validation.");
      await writeVerification(worktree, target.sha, profile, { stages: passed, env });
    },
    { print: record },
  );
  try {
    await validate;
  } finally {
    captureOutput(previous);
  }
}
