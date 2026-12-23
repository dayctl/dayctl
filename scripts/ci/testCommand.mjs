import path from "node:path";
import { doctor } from "./commands.mjs";
import { describePlan, isJobRequired } from "./changePlan.mjs";
import { computePlan } from "./planCommand.mjs";
import { git, repositoryState } from "./git.mjs";
import { withOperationLock } from "./lock.mjs";
import { BlockedError, TimeoutError, inCheckout, isolated } from "./preflight.mjs";
import { freePort, runStageSequence, validationStages } from "./pipeline.mjs";
import { cancelExecution, captureOutput, run } from "./process.mjs";
import { createRun, finalizeRun, latestRun, recordLine } from "./report.mjs";
import { parseStressArgs, runStress } from "./stress.mjs";
import { chooseAction, chooseFollowUp, createView } from "./view.mjs";

const EXIT = { passed: 0, failed: 1, flaky: 1, timeout: 124, blocked: 2, cancelled: 130 };

const USAGE =
  "Usage: ./test [plan [--base REF]|affected [--base REF]|quick|ci [--force]|stress [--repeat N] [--filter name]... [--seed N] [--budget MIN] [--tree]|release|report [--json]|retry|doctor|help]";

const GROUP_FOR_JOB = {
  migrations: "migrations",
  frontend: "frontend",
  native: "rust",
  browser: "webkit",
};
const GROUP_LABEL = {
  migrations: "Migrations",
  frontend: "Frontend",
  rust: "Native Rust",
  webkit: "WebKit",
};

function parsePlanArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--base" && args[index + 1]) options.base = args[++index];
    else throw new Error(`Invalid option: ${args[index]}.`);
  }
  return options;
}

function localPlan(root, { base } = {}) {
  return computePlan(root, { ...process.env, DAYCTL_EVENT_NAME: "local", DAYCTL_BASE_SHA: base });
}

async function withReport(root, profile, config, action) {
  const state = await repositoryState(root);
  const tree = await git(root, ["rev-parse", "HEAD^{tree}"]);
  const testRun = await createRun(root, { profile, tree, config, ...state });
  const view = createView({ profile, sha: state.sha });
  const print = (line) => view.line(recordLine(testRun, line));
  const previous = captureOutput(print);
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    cancelExecution();
  };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  signals.forEach((signal) => process.on(signal, cancel));
  let outcome = "passed";
  try {
    await action({ testRun, print });
  } catch (error) {
    if (error instanceof BlockedError) outcome = "blocked";
    else if (error instanceof TimeoutError) outcome = "timeout";
    else outcome = "failed";
    print(error.message);
    view.note(error.message);
  } finally {
    signals.forEach((signal) => process.removeListener(signal, cancel));
    captureOutput(previous);
    view.close();
  }
  if (cancelled) outcome = "cancelled";
  const summary = await finalizeRun(testRun, outcome);
  for (const failure of summary.failures)
    console.log(`\n${failure.title} (${failure.status})\n${failure.errors[0]}`);
  console.log(`\nResult: ${summary.result.toUpperCase()}`);
  if (!["passed"].includes(summary.result) && !["quick", "stress", "affected"].includes(profile))
    console.log("Push stays blocked for this commit.");
  console.log(`Diagnostics saved to: ${testRun.dir}`);
  process.exitCode = EXIT[summary.result];
  return testRun.dir;
}

const quick = (root) =>
  withReport(root, "quick", {}, async ({ testRun }) => {
    const cli = path.join(root, "scripts/ci/cli.mjs");
    for (const group of ["migrations", "frontend"]) {
      const result = await run(process.execPath, [cli, "pipeline", "checks", group], {
        cwd: root,
        env: { ...process.env, DAYCTL_ARTIFACTS: testRun.dir },
      });
      if (result.code !== 0) throw new Error(`Quick checks failed in ${group}.`);
    }
  });

async function plan(root, args) {
  const planResult = await localPlan(root, parsePlanArgs(args));
  console.log(describePlan(planResult));
}

const affected = (root, args) =>
  withReport(root, "affected", parsePlanArgs(args), async ({ testRun, print }) => {
    const planResult = await localPlan(root, parsePlanArgs(args));
    print(describePlan(planResult));
    const cli = path.join(root, "scripts/ci/cli.mjs");
    for (const [job, group] of Object.entries(GROUP_FOR_JOB)) {
      if (!isJobRequired(planResult, job)) {
        print(`[SKIP] ${GROUP_LABEL[group]} (no relevant changes)`);
        continue;
      }
      const result = await run(process.execPath, [cli, "pipeline", "checks", group], {
        cwd: root,
        env: { ...process.env, DAYCTL_ARTIFACTS: testRun.dir },
      });
      if (result.code !== 0) throw new Error(`Affected checks failed in ${GROUP_LABEL[group]}.`);
    }
  });

export const validate = (root, profile, label, options) =>
  withOperationLock(root, () =>
    withReport(root, label, options, async ({ testRun, print }) => {
      process.env.DAYCTL_ARTIFACTS = testRun.dir;
      try {
        await isolated(root, profile, { print, ...options });
      } finally {
        delete process.env.DAYCTL_ARTIFACTS;
      }
    }),
  );

function stress(root, args) {
  const options = parseStressArgs(args);
  return withOperationLock(root, () =>
    withReport(root, "stress", options, async ({ testRun, print }) => {
      const execute = async ({ worktree, env }) => {
        if (!options.tree) {
          const install = await run("pnpm", ["exec", "playwright", "install", "webkit"], {
            cwd: worktree,
            env,
          });
          if (install.code !== 0) throw new Error("WebKit installation failed.");
        }
        const { failed, empty, timedOut, classified } = await runStress({
          cwd: worktree,
          env,
          artifacts: testRun.dir,
          port: freePort,
          print,
          ...options,
        });
        for (const test of classified.filter((item) => item.status !== "passed"))
          print(`${test.status.toUpperCase().padEnd(9)} ${test.title}`);
        print(
          `${classified.filter((item) => item.status === "passed").length}/${classified.length} browser tests stable. Seed ${options.seed}.`,
        );
        if (timedOut)
          throw new TimeoutError(`Stress budget of ${options.budget} minutes exhausted.`);
        if (failed) throw new Error("Stress run found failures.");
        if (empty) throw new BlockedError("No matching tests were executed.");
      };
      if (options.tree) await execute({ worktree: root, env: process.env });
      else await inCheckout(root, "checks", execute, { print });
    }),
  );
}

async function report(args = []) {
  const latest = await latestRun();
  if (!latest) return console.log("No diagnostic reports yet. Run ./test ci first.");
  if (args.includes("--json"))
    return console.log(JSON.stringify({ ...latest.manifest, ...latest.summary, dir: latest.dir }));
  console.log(
    `Run: ${latest.manifest?.id}\nProfile: ${latest.manifest?.profile}\nCommit: ${latest.manifest?.sha}\nResult: ${latest.summary?.result ?? "incomplete (no summary written)"}`,
  );
  for (const stage of latest.summary?.stages ?? [])
    console.log(
      `  ${stage.status.padEnd(11)} ${stage.name} (${(stage.durationMs / 1000).toFixed(1)}s)`,
    );
  for (const failure of latest.summary?.failures ?? [])
    console.log(`\n${failure.title} (${failure.status})\n  ${failure.reproduce}`);
  console.log(`Full report: ${path.join(latest.dir, "report.html")}`);
}

async function retry(root) {
  const latest = await latestRun();
  const failed =
    latest?.summary?.stages.filter((item) => item.status === "failed").map((item) => item.name) ??
    [];
  const env = latest && { ...process.env, DAYCTL_ARTIFACTS: path.join(latest.dir, "retry") };
  const stages = latest
    ? validationStages(root, env).filter(([name]) => failed.includes(name))
    : [];
  const skipped = failed.filter((name) => !stages.some(([stageName]) => stageName === name));
  if (skipped.length) console.log(`Not retryable on their own: ${skipped.join(", ")}.`);
  if (!stages.length) return console.log("No retryable failed stage in the last report.");
  console.log("Diagnostic retry in the working tree. It never creates a validation record.");
  await runStageSequence(stages);
}

async function openPath(file, program) {
  await run(program, [file]);
}

async function followUp(root, dir) {
  const next = await chooseFollowUp();
  if (next === "retry") return retry(root);
  if (next === "logs") return openPath(path.join(dir, "logs/run.log"), "less");
  if (next === "open") return openPath(path.join(dir, "report.html"), "open");
}

const commands = {
  plan,
  affected,
  quick: (root) => quick(root),
  ci: (root, args) => validate(root, "checks", "ci", { force: args.includes("--force") }),
  release: (root) => validate(root, "release-equivalent", "release", {}),
  stress,
  report: (_root, args) => report(args),
  retry,
  doctor: () => doctor(),
  help: () => console.log(USAGE),
};

export async function testCommand(root, subcommand, args = []) {
  if (!subcommand) {
    const choice = await chooseAction([
      { label: "What would run (plan)", value: "plan" },
      { label: "Affected checks", value: "affected" },
      { label: "Quick checks", value: "quick" },
      { label: "Full CI validation", value: "ci" },
      { label: "Stress tests", value: "stress" },
      { label: "Release validation", value: "release" },
      { label: "Last report", value: "report" },
      { label: "Environment doctor", value: "doctor" },
    ]);
    if (choice) return testCommand(root, choice, args);
    if (!process.stdin.isTTY) {
      console.log(USAGE);
      process.exitCode = 1;
    }
    return;
  }
  if (!Object.hasOwn(commands, subcommand))
    throw new Error(`Unknown ./test command: ${subcommand}. ${USAGE}`);
  const allowed = {
    ci: ["--force"],
    report: ["--json"],
    stress: null,
    plan: null,
    affected: null,
  }[subcommand];
  if (allowed !== null && args.some((arg) => !(allowed ?? []).includes(arg)))
    throw new Error(`Invalid option for ./test ${subcommand}. ${USAGE}`);
  const dir = await commands[subcommand](root, args);
  if (dir && ["quick", "ci", "stress", "release", "affected"].includes(subcommand))
    return followUp(root, dir);
}
