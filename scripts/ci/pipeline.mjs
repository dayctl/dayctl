import { createServer } from "node:net";
import path from "node:path";
import { inspectEnvironment } from "./environment.mjs";
import { repositoryState } from "./git.mjs";
import { run } from "./process.mjs";
import { runMigrationHistoryCheck } from "./migrations.mjs";
import { checkDocumentationLinks } from "./docLinks.mjs";
import { stage } from "./stage.mjs";

export async function runStageSequence(stages, execute = stage) {
  for (const [name, action] of stages) await execute(name, action);
}

async function command(root, executable, args, env = process.env) {
  const result = await run(executable, args, { cwd: root, env, timeout: STAGE_TIMEOUT_MS });
  if (result.code !== 0) throw new Error(`${executable} ${args.join(" ")} exited ${result.code}.`);
}

export const STAGE_TIMEOUT_MS = 45 * 60_000;

export const unstableSpecs = ["calendar-overlap"];

export const groups = ["migrations", "frontend", "rust", "webkit"];

const usesRust = (group) => !group || group === "rust";

export async function reapPort(port, { exec = run } = {}) {
  if (!port) return [];
  const listeners = await exec("lsof", ["-ti", `:${port}`], { inherit: false }).catch(() => null);
  const pids = (listeners?.stdout ?? "")
    .split("\n")
    .map((value) => Number(value.trim()))
    .filter((pid) => Number.isInteger(pid) && pid > 0);
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
  return pids;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(String(port)));
    });
  });
}

export function validationStages(root, env = process.env, group = null) {
  const runPnpm = (args, extra) =>
    command(root, "pnpm", args, {
      ...env,
      DAYCTL_ARTIFACTS: undefined,
      CI: "true",
      TZ: "UTC",
      ...extra,
    });
  const vitest = (name, args) =>
    runPnpm([
      "test",
      ...args,
      ...(env.DAYCTL_ARTIFACTS
        ? [
            "--reporter=default",
            "--reporter=json",
            `--outputFile.json=${path.join(env.DAYCTL_ARTIFACTS, `vitest-${name}.json`)}`,
          ]
        : []),
    ]);

  const cargo = (args) => command(root, "cargo", args, env);
  const manifest = ["--manifest-path", "src-tauri/Cargo.toml"];

  const playwright = async (name, extra) => {
    const artifacts = env.DAYCTL_ARTIFACTS;
    await runPnpm(
      [
        "exec",
        "playwright",
        "test",
        "--project=webkit",
        "--workers=1",
        "--fail-on-flaky-tests",
        ...(artifacts ? ["--reporter=list,json"] : []),
        ...extra,
      ],
      {
        PLAYWRIGHT_PORT: env.PLAYWRIGHT_PORT ?? (await freePort()),
        ...(artifacts
          ? {
              PLAYWRIGHT_OUTPUT_DIR: path.join(artifacts, "playwright", name),
              PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(artifacts, `playwright-${name}.json`),
            }
          : {}),
      },
    );
  };

  const all = [
    ["Migration history", ["migrations"], () => runMigrationHistoryCheck(root)],
    ["Frontend lint", ["frontend"], () => runPnpm(["lint"])],
    ["Formatting", ["frontend"], () => runPnpm(["format:check"])],
    [
      "Documentation links",
      ["frontend"],
      async () => {
        const problems = await checkDocumentationLinks(root);
        if (problems.length) throw new Error(problems.join("\n"));
      },
    ],
    ["TypeScript", ["frontend"], () => runPnpm(["typecheck"])],
    [
      "Application tests",
      ["frontend"],
      () => vitest("application", ["--project=unit", "--project=integration"]),
    ],
    [
      "Infrastructure tests",
      ["frontend"],
      () => vitest("infrastructure", ["--project=infrastructure", "--maxWorkers=1"]),
    ],
    [
      "Distribution tests",
      ["frontend"],
      () => vitest("distribution", ["--project=distribution", "--maxWorkers=1"]),
    ],
    ["Production frontend build", ["rust"], () => runPnpm(["build"])],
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
        await playwright("webkit", []);
      },
    ],
  ];

  if (env.DAYCTL_ARTIFACTS)
    all.push([
      "Unstable test repeat",
      ["webkit"],
      () => playwright("unstable", [...unstableSpecs, "--repeat-each=3", "--retries=0"]),
    ]);

  return all
    .filter(([, members]) => !group || members.includes(group))
    .map(([name, , action]) => [name, action]);
}

export async function executePipeline(root, profile = "checks", env = process.env, group = null) {
  if (profile !== "checks") throw new Error(`Unknown pipeline profile: ${profile}.`);
  if (group && !groups.includes(group))
    throw new Error(`Unknown validation group: ${profile} ${group}.`);
  const state = await repositoryState(root);
  console.log(
    `dayctl preflight\n\nCommit:  ${state.sha.slice(0, 7)}\nBranch:  ${state.branch}\nProfile: ${profile}${group ? ` (${group} only)` : ""}\n`,
  );

  const environment = [
    "Environment validation",
    async () => {
      const inspected = await inspectEnvironment({
        pnpm: group !== "migrations",
        rust: usesRust(group),
      });
      if (inspected.failures.length)
        throw new Error(
          `Toolchain validation failed:\n${inspected.failures.map((item) => `- ${item}`).join("\n")}`,
        );
    },
  ];

  await runStageSequence([environment, ...validationStages(root, env, group)]);
  console.log("\nPreflight passed.");
}
