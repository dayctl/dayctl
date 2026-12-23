import { vitestExecutedCount } from "./vitestReport.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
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

export function parseStressArgs(args) {
  const options = { repeat: 5, filters: [], seed: Date.now() % 100_000, tree: false };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === "--tree") options.tree = true;
    else if (flag === "--filter" && args[index + 1]) options.filters.push(args[++index]);
    else if ((flag === "--repeat" || flag === "--seed") && /^\d+$/.test(args[index + 1] ?? ""))
      options[flag.slice(2)] = Number(args[++index]);
    else throw new Error(`Invalid stress option: ${flag}.`);
  }
  if (options.repeat < 1 || options.repeat > 100)
    throw new Error("--repeat must be between 1 and 100.");
  if (options.filters.some((filter) => filter.startsWith("-")))
    throw new Error("--filter takes a test name.");
  return options;
}

export async function runStress({ cwd, env, artifacts, port, repeat, filters, seed, print }) {
  const targets = filters.length ? filters : stressTargets;
  const rounds = [
    ["one-worker", ["--workers=1"]],
    ["contended", ["--workers=4", "--fully-parallel"]],
  ];
  const results = [];
  let failed = false;
  let unitExecuted = 0;
  const unitReport = path.join(artifacts, "vitest-stress.json");
  for (const [name, extra] of rounds) {
    const json = path.join(artifacts, `playwright-${name}.json`);
    await stage(
      `Browser stress (${name}, ${repeat}x)`,
      async () => {
        const result = await run(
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
            ...extra,
            ...targets,
          ],
          {
            cwd,
            env: {
              ...env,
              CI: "true",
              TZ: "UTC",
              PLAYWRIGHT_PORT: await port(),
              PLAYWRIGHT_OUTPUT_DIR: path.join(artifacts, "playwright", name),
              PLAYWRIGHT_JSON_OUTPUT_NAME: json,
            },
          },
        );
        results.push(...classifyResults(JSON.parse(await readFile(json, "utf8"))));
        if (result.code !== 0) throw new Error("Browser stress failed.");
      },
      print,
    ).catch(() => (failed = true));
  }
  await stage(
    `Shuffled unit tests (seed ${seed})`,
    async () => {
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
        { cwd, env: { ...env, CI: "true", TZ: "UTC" } },
      );
      if (result.code !== 0) throw new Error("Shuffled unit tests failed.");
      unitExecuted = vitestExecutedCount(JSON.parse(await readFile(unitReport, "utf8")));
    },
    print,
  ).catch(() => (failed = true));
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
    classified: [...titles].map(([title, attempts]) => ({
      title,
      status: classify(attempts),
      attempts,
    })),
  };
}
