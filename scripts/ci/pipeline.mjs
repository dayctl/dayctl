import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expectedNode, expectedPnpm, expectedRust, inspectEnvironment } from "./environment.mjs";
import { repositoryState } from "./git.mjs";
import { run } from "./process.mjs";
import { verifyNativeArtifacts } from "./artifacts.mjs";
import { runMigrationHistoryCheck } from "./migrations.mjs";
import { writeVerification } from "./verification.mjs";

async function stage(name, action) {
  const started = Date.now();
  try {
    await action();
    console.log(`[PASS] ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } catch (error) {
    console.error(`[FAIL] ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    throw error;
  }
}

export async function runStageSequence(stages, execute = stage) {
  for (const [name, action] of stages) await execute(name, action);
}

async function command(root, executable, args, env = process.env) {
  const result = await run(executable, args, { cwd: root, env });
  if (result.code !== 0) throw new Error(`${executable} ${args.join(" ")} exited ${result.code}.`);
}

export async function executePipeline(root, profile = "checks", env = process.env) {
  if (!["checks", "release-equivalent"].includes(profile))
    throw new Error(`Unknown pipeline profile: ${profile}.`);
  const native = profile === "release-equivalent";
  const state = await repositoryState(root);
  console.log(
    `Yellowey preflight\n\nCommit:  ${state.sha.slice(0, 7)}\nBranch:  ${state.branch}\nProfile: ${profile}\n${state.dirty ? "Uncommitted changes excluded from validation record.\n" : ""}`,
  );

  const stages = [
    [
      "Environment validation",
      async () => {
        const inspected = await inspectEnvironment({ native });
        if (inspected.failures.length)
          throw new Error(
            `Toolchain validation failed:\n${inspected.failures.map((item) => `- ${item}`).join("\n")}`,
          );
        const node = await run("node", ["--version"], { cwd: root, env, inherit: false });
        const pnpm = await run("pnpm", ["--version"], { cwd: root, env, inherit: false });
        const rust = await run("rustc", ["--version"], { cwd: root, env, inherit: false });
        if (
          node.stdout.trim() !== expectedNode ||
          pnpm.stdout.trim() !== expectedPnpm ||
          !rust.stdout.startsWith(expectedRust)
        )
          throw new Error("Pinned Node, pnpm or Rust version mismatch.");
      },
    ],
  ];

  const runPnpm = (script) => command(root, "pnpm", script, { ...env, CI: "true", TZ: "UTC" });
  stages.push(
    ["Migration history", () => runMigrationHistoryCheck(root)],
    ["Frontend lint", () => runPnpm(["lint"])],
    ["Formatting", () => runPnpm(["format:check"])],
    ["TypeScript", () => runPnpm(["typecheck"])],
    ["Vitest", () => runPnpm(["test"])],
    ["Production frontend build", () => runPnpm(["build"])],
    [
      "Rust dependency preparation",
      () =>
        command(
          root,
          "cargo",
          ["fetch", "--locked", "--manifest-path", "src-tauri/Cargo.toml"],
          env,
        ),
    ],
    ["License policy and resources", () => runPnpm(["licenses:generate"])],
    [
      "Rust formatting",
      () =>
        command(
          root,
          "cargo",
          ["fmt", "--manifest-path", "src-tauri/Cargo.toml", "--", "--check"],
          env,
        ),
    ],
    [
      "Rust Clippy",
      () =>
        command(
          root,
          "cargo",
          [
            "clippy",
            "--manifest-path",
            "src-tauri/Cargo.toml",
            "--all-targets",
            "--locked",
            "--",
            "-D",
            "warnings",
          ],
          env,
        ),
    ],
    [
      "Rust tests",
      () =>
        command(
          root,
          "cargo",
          ["test", "--manifest-path", "src-tauri/Cargo.toml", "--locked"],
          env,
        ),
    ],
    [
      "WebKit browser smoke tests",
      async () => {
        await runPnpm(["exec", "playwright", "install", "webkit"]);
        await runPnpm(["exec", "playwright", "test", "--project=webkit"]);
      },
    ],
  );

  let artifacts;
  if (native) {
    const override = path.join(
      path.dirname(env.CARGO_TARGET_DIR ?? root),
      "yellowey-tauri-local.json",
    );
    await writeFile(
      override,
      JSON.stringify({
        bundle: { createUpdaterArtifacts: false, macOS: { signingIdentity: "-" } },
      }),
    );
    stages.push([
      "Universal macOS build",
      () =>
        command(
          root,
          "pnpm",
          [
            "tauri",
            "build",
            "--target",
            "universal-apple-darwin",
            "--bundles",
            "app,dmg",
            "--config",
            override,
            "--",
            "--locked",
          ],
          env,
        ),
    ]);
    stages.push([
      "Artifact verification",
      async () => {
        const { version } = JSON.parse(
          await (
            await import("node:fs/promises")
          ).readFile(path.join(root, "package.json"), "utf8"),
        );
        artifacts = await verifyNativeArtifacts(root, version, env.CARGO_TARGET_DIR);
      },
    ]);
  }

  await runStageSequence(stages);
  if (native)
    console.log(
      `Artifacts: ${artifacts.app}\n           ${artifacts.dmg}\nSigning: unsigned local validation; updater signatures not tested.`,
    );

  const current = await repositoryState(root);
  if (current.sha === state.sha && !current.dirty) {
    const record = await writeVerification(root, state.sha, profile);
    console.log(`Verification record: ${record}`);
  }
  console.log("\nPreflight passed.");
}
