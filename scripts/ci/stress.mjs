import { vitestExecutedCount } from "./vitestReport.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { reapPort } from "./pipeline.mjs";
import { run } from "./process.mjs";
import { stage } from "./stage.mjs";

export const stressTargets = [
  "calendar-overlap",
  "settings-search",
  "event-editor-submit",
  "calendar-pager-settle",
  "month-overflow",
];

function* walkSpecs(suite) {
  for (const spec of suite.specs ?? []) yield spec;
  for (const child of suite.suites ?? []) yield* walkSpecs(child);
}

export function classify(outcomes) {
  const attempts = outcomes.filter((status) => status !== "skipped");
  if (!attempts.length) return "blocked";
  if (attempts.every((status) => status === "interrupted")) return "cancelled";
  const passed = attempts.filter((status) => status === "passed").length;
  return passed === attempts.length ? "passed" : passed ? "flaky" : "failed";
}

export function classifyResults(report) {
  const outcomes = new Map();
  for (const suite of report.suites ?? [])
    for (const spec of walkSpecs(suite)) {
      const title = `${spec.file} > ${spec.title}`;
      outcomes.set(title, [
        ...(outcomes.get(title) ?? []),
        ...(spec.tests ?? []).flatMap((test) => test.results.map((result) => result.status)),
      ]);
    }
  return [...outcomes].map(([title, attempts]) => ({
    title,
    status: classify(attempts),
    attempts,
  }));
}

export const DEFAULT_BUDGET_MINUTES = 15;

export function parseStressArgs(args) {
  const options = {
    repeat: 5,
    filters: [],
    seed: Date.now() % 100_000,
    tree: false,
    budget: DEFAULT_BUDGET_MINUTES,
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === "--tree") options.tree = true;
    else if (flag === "--filter" && args[index + 1]) options.filters.push(args[++index]);
    else if (
      ["--repeat", "--seed", "--budget"].includes(flag) &&
      /^\d+$/.test(args[index + 1] ?? "")
    )
      options[flag.slice(2)] = Number(args[++index]);
    else throw new Error(`Invalid stress option: ${flag}.`);
  }
  if (options.repeat < 1 || options.repeat > 100)
    throw new Error("--repeat must be between 1 and 100.");
  if (options.budget < 1 || options.budget > 180)
    throw new Error("--budget must be between 1 and 180 minutes.");
  if (options.filters.some((filter) => filter.startsWith("-")))
    throw new Error("--filter takes a test name.");
  return options;
}

export async function runStress({
  cwd,
  env,
  artifacts,
  port,
  repeat,
  filters,
  seed,
  budget = DEFAULT_BUDGET_MINUTES,
  print,
}) {
  const targets = filters.length ? filters : stressTargets;
  const deadline = Date.now() + budget * 60_000;
  const remaining = () => deadline - Date.now();
  const results = [];
  let failed = false;
  let timedOut = false;
  let unitExecuted = 0;
  const unitReport = path.join(artifacts, "vitest-stress.json");
  const bounded = async (name, action) => {
    if (remaining() <= 0) {
      timedOut = true;
      print(`[BLOCKED] ${name} (stress budget of ${budget} minutes exhausted)`);
      return false;
    }
    return stage(name, action, print).then(
      () => true,
      () => ((failed = true), false),
    );
  };

  const browserRound = (name, workers) =>
    bounded(`Browser stress (${name}, ${repeat}x)`, async () => {
      const json = path.join(artifacts, `playwright-${name}.json`);
      const assigned = await port();
      let result;
      try {
        result = await run(
          "pnpm",
          [
            "exec",
            "playwright",
            "test",
            "--project=webkit",
            `--repeat-each=${repeat}`,
            "--retries=0",
            "--pass-with-no-tests",
            "--reporter=list,json",
            `--workers=${workers}`,
            ...targets,
          ],
          {
            cwd,
            timeout: remaining(),
            env: {
              ...env,
              CI: "true",
              TZ: "UTC",
              PLAYWRIGHT_PORT: assigned,
              PLAYWRIGHT_OUTPUT_DIR: path.join(artifacts, "playwright", name),
              PLAYWRIGHT_JSON_OUTPUT_NAME: json,
            },
          },
        );
      } finally {
        const orphans = await reapPort(assigned);
        if (orphans.length) print(`Stopped ${orphans.length} leftover test server process.`);
      }
      const report = await readFile(json, "utf8").catch(() => null);
      if (report) results.push(...classifyResults(JSON.parse(report)));
      if (result.code === 124) {
        timedOut = true;
        throw new Error("Browser stress exceeded the stress budget.");
      }
      if (result.code !== 0) throw new Error("Browser stress failed.");
    });

  const baseline = await browserRound("one-worker", 1);
  if (!baseline)
    print("Skipping the contended round: the one-worker baseline did not pass cleanly.");
  else await browserRound("contended", 2);

  await bounded(`Shuffled unit tests (seed ${seed})`, async () => {
    const result = await run(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        ...filters,
        "--passWithNoTests",
        "--reporter=default",
        "--reporter=json",
        `--outputFile.json=${unitReport}`,
        "--sequence.shuffle",
        `--sequence.seed=${seed}`,
      ],
      { cwd, timeout: remaining(), env: { ...env, CI: "true", TZ: "UTC" } },
    );
    if (result.code === 124) {
      timedOut = true;
      throw new Error("Shuffled unit tests exceeded the stress budget.");
    }
    if (result.code !== 0) throw new Error("Shuffled unit tests failed.");
    unitExecuted = vitestExecutedCount(JSON.parse(await readFile(unitReport, "utf8")));
  });
  const titles = new Map();
  for (const { title, attempts } of results)
    titles.set(title, [...(titles.get(title) ?? []), ...attempts]);
  const browserExecuted = [...titles.values()].some((attempts) =>
    attempts.some((status) => ["passed", "failed", "timedOut"].includes(status)),
  );
  const empty = !browserExecuted && unitExecuted === 0;

  return {
    failed,
    empty,
    timedOut,
    classified: [...titles].map(([title, attempts]) => ({
      title,
      status: classify(attempts),
      attempts,
    })),
  };
}
