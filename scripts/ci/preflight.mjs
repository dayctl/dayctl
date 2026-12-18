import { existsSync } from "node:fs";
import { cp, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { cleanEnvironment, inspectEnvironment } from "./environment.mjs";
import { repositoryState } from "./git.mjs";
import { run } from "./process.mjs";
import { withWorktree } from "./workspace.mjs";
import { withPreflightCache } from "./cache.mjs";
import { ensureCargoTools } from "./tools.mjs";
import { writeVerification } from "./verification.mjs";

async function stage(name, action) {
  const start = Date.now();
  try {
    const result = await action();
    console.log(`[PASS] ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
    return result;
  } catch (error) {
    console.error(`[FAIL] ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
    throw error;
  }
}

async function prepareDependencies(worktree, env) {
  await stage("Locked dependencies", async () => {
    const result = await run(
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
    );
    if (result.code !== 0) throw new Error("Frozen dependency installation failed.");
  });
  await stage("Pinned license tools", () => ensureCargoTools(env, { cwd: worktree }));
}

export async function isolated(root, profile) {
  const target = await repositoryState(root);
  console.log(
    `Target commit: ${target.sha}; uncommitted changes ${target.dirty ? "excluded" : "none"}.`,
  );
  const doctor = await inspectEnvironment({
    native: profile === "release-equivalent",
    licenseTools: false,
  });
  if (doctor.failures.length) throw new Error(doctor.failures.join("\n"));
  await withPreflightCache(profile, (cache) => validate(root, profile, target, cache));
}

async function validate(root, profile, target, cache) {
  await withWorktree(root, target.sha, async ({ temp, worktree }) => {
    const env = cleanEnvironment(temp, cache);
    await prepareDependencies(worktree, env);
    if (cache && existsSync(env.CARGO_TARGET_DIR))
      await stage("Discard cached workspace build", async () => {
        const result = await run(
          "cargo",
          ["clean", "--locked", "--manifest-path", "src-tauri/Cargo.toml", "-p", "dayctl"],
          { cwd: worktree, env },
        );
        if (result.code !== 0) throw new Error("Discarding the cached workspace build failed.");
      });
    try {
      await stage("Shared validation pipeline", async () => {
        const result = await run("pnpm", ["check"], { cwd: worktree, env });
        if (result.code !== 0) throw new Error("Shared checks pipeline failed.");
      });
    } catch (error) {
      if (process.env.GITHUB_ACTIONS === "true") {
        for (const name of ["test-results", "playwright-report"]) {
          await cp(path.join(worktree, name), path.join(root, ".ci-artifacts", target.sha, name), {
            recursive: true,
            force: true,
          }).catch(() => undefined);
        }
      }
      throw error;
    }
    if (profile === "release-equivalent") {
      const config = path.join(temp, "tauri-local.json");
      await import("node:fs/promises").then(({ writeFile }) =>
        writeFile(
          config,
          JSON.stringify({
            build: { beforeBuildCommand: null },
            bundle: { createUpdaterArtifacts: false, macOS: { signingIdentity: "-" } },
          }),
        ),
      );
      await stage("Universal macOS build", async () => {
        const result = await run(
          "pnpm",
          [
            "tauri",
            "build",
            "--target",
            "universal-apple-darwin",
            "--bundles",
            "app,dmg",
            "--config",
            config,
            "--",
            "--locked",
          ],
          { cwd: worktree, env },
        );
        if (result.code !== 0) throw new Error("Universal Tauri build failed.");
      });
      let artifacts;
      await stage("Artifact verification", async () => {
        const { verifyNativeArtifacts } = await import("./artifacts.mjs");
        const manifest = JSON.parse(await readFile(path.join(worktree, "package.json"), "utf8"));
        artifacts = await verifyNativeArtifacts(worktree, manifest.version, env.CARGO_TARGET_DIR);
        const retained = path.join(root, "artifacts", target.sha);
        await mkdir(retained, { recursive: true });
        await cp(path.dirname(path.dirname(artifacts.app)), path.join(retained, "bundle"), {
          recursive: true,
        });
        artifacts.retained = retained;
      });
      await writeVerification(worktree, target.sha, profile);
      console.log(`Unsigned local artifacts retained: ${artifacts.retained}`);
    }
    const unchanged = await repositoryState(root);
    if (unchanged.sha !== target.sha) throw new Error("HEAD changed during validation.");
  });
}
