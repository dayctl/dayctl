import { writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { inspectEnvironment } from "./environment.mjs";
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

export const groups = ["migrations", "frontend", "rust", "webkit"];

const usesRust = (group) => !group || group === "rust";

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(String(port)));
    });
  });
}

export function mayRecord(group, before, after) {
  return !group && !before.dirty && !after.dirty && before.sha === after.sha;
}

export function validationStages(root, env = process.env, group = null) {
  const runPnpm = (args, extra) =>
    command(root, "pnpm", args, { ...env, CI: "true", TZ: "UTC", ...extra });
  const cargo = (args) => command(root, "cargo", args, env);
  const manifest = ["--manifest-path", "src-tauri/Cargo.toml"];

  const all = [
    ["Migration history", ["migrations"], () => runMigrationHistoryCheck(root)],
    ["Frontend lint", ["frontend"], () => runPnpm(["lint"])],
    ["Formatting", ["frontend"], () => runPnpm(["format:check"])],
    ["TypeScript", ["frontend"], () => runPnpm(["typecheck"])],
    ["Vitest", ["frontend"], () => runPnpm(["test"])],
    ["Production frontend build", ["frontend", "rust"], () => runPnpm(["build"])],
    ["Rust dependency preparation", ["rust"], () => cargo(["fetch", "--locked", ...manifest])],
    ["License policy and resources", ["rust"], () => runPnpm(["licenses:generate"])],
    ["Rust formatting", ["rust"], () => cargo(["fmt", ...manifest, "--", "--check"])],
    [
      "Rust Clippy",
      ["rust"],
      () => cargo(["clippy", ...manifest, "--all-targets", "--locked", "--", "-D", "warnings"]),
    ],
    ["Rust tests", ["rust"], () => cargo(["test", ...manifest, "--locked"])],
    [
      "WebKit browser smoke tests",
      ["webkit"],
      async () => {
        await runPnpm(["exec", "playwright", "install", "webkit"]);
        const shard = group === "webkit" && env.PLAYWRIGHT_SHARD;
        await runPnpm(
          [
            "exec",
            "playwright",
            "test",
            "--project=webkit",
            ...(shard ? [`--shard=${shard}`, "--workers=1"] : []),
          ],
          { PLAYWRIGHT_PORT: env.PLAYWRIGHT_PORT ?? (await freePort()) },
        );
      },
    ],
  ];

  return all
    .filter(([, members]) => !group || members.includes(group))
    .map(([name, , action]) => [name, action]);
}

export async function executePipeline(root, profile = "checks", env = process.env, group = null) {
  if (!["checks", "release-equivalent"].includes(profile))
    throw new Error(`Unknown pipeline profile: ${profile}.`);
  if (group && (profile !== "checks" || !groups.includes(group)))
    throw new Error(`Unknown validation group: ${profile} ${group}.`);
  const native = profile === "release-equivalent";
  const state = await repositoryState(root);
  console.log(
    `dayctl preflight\n\nCommit:  ${state.sha.slice(0, 7)}\nBranch:  ${state.branch}\nProfile: ${profile}${group ? ` (${group} only)` : ""}\n${state.dirty ? "Uncommitted changes excluded from validation record.\n" : ""}`,
  );

  const environment = [
    "Environment validation",
    async () => {
      const inspected = await inspectEnvironment({
        native,
        pnpm: group !== "migrations",
        rust: usesRust(group),
      });
      if (inspected.failures.length)
        throw new Error(
          `Toolchain validation failed:\n${inspected.failures.map((item) => `- ${item}`).join("\n")}`,
        );
    },
  ];
  const stages = [environment, ...validationStages(root, env, group)];

  let artifacts;
  if (native) {
    const override = path.join(
      path.dirname(env.CARGO_TARGET_DIR ?? root),
      "dayctl-tauri-local.json",
    );
    await writeFile(
      override,
      JSON.stringify({
        build: { beforeBuildCommand: null },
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
  if (mayRecord(group, state, current)) {
    const record = await writeVerification(root, state.sha, profile);
    console.log(`Verification record: ${record}`);
  }
  console.log("\nPreflight passed.");
}
