import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { run } from "./process.mjs";
import { reportHtml } from "./reportHtml.mjs";
import { parseStageLine } from "./stage.mjs";
import { vitestFailures } from "./vitestReport.mjs";

export function reportsRoot(env = process.env) {
  return env.DAYCTL_REPORTS_DIR ?? path.join(os.homedir(), ".cache/dayctl/test-runs");
}

const KEPT_ENV_KEYS = ["CI", "TZ", "LANG", "NODE_ENV", "PLAYWRIGHT_PORT", "GITHUB_ACTIONS"];
const RUN_ID = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-\d+-[a-z0-9]{7}(?:-[a-f0-9]{8})?$/;
const KEPT_RUNS = 20;

const SECRETS = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_\w{20,}/g,
  /(?<=bearer )[\w.~+/-]{8,}=*/gi,
  /(?<=\b(?:token|secret|password|api[_-]?key)=)[^\s&"']+/gi,
  /(?<=:\/\/)[^\s/@:]+:[^\s/@]+(?=@)/g,
];

export const redact = (text) =>
  SECRETS.reduce((value, pattern) => value.replace(pattern, "[redacted]"), text);

const writeJson = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);

export async function createRun(
  root,
  { profile, sha = "unknown", tree, branch, dirty, config = {}, env = process.env, toolVersions },
) {
  const startedAt = new Date().toISOString();
  const id = `${startedAt.replace(/[:.]/g, "-")}-${process.pid}-${sha.slice(0, 7)}-${randomUUID().slice(0, 8)}`;
  const dir = path.join(reportsRoot(env), id);
  await mkdir(path.join(dir, "logs"), { recursive: true, mode: 0o700 });
  const version = (command, args) =>
    run(command, args, { cwd: root, inherit: false }).then(
      (result) => (result.code === 0 ? result.stdout.trim() : "unavailable"),
      () => "unavailable",
    );
  const [node, pnpm, rustc, xcode] =
    toolVersions ??
    (await Promise.all([
      version("node", ["--version"]),
      version("pnpm", ["--version"]),
      version("rustc", ["--version"]),
      version("xcodebuild", ["-version"]),
    ]));
  await writeJson(path.join(dir, "environment.json"), {
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    cpus: os.cpus().length,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    node,
    pnpm,
    rustc,
    xcode,
    env: Object.fromEntries(
      KEPT_ENV_KEYS.filter((key) => key in env).map((key) => [key, env[key]]),
    ),
  });
  await writeJson(path.join(dir, "manifest.json"), {
    id,
    sha,
    tree,
    branch,
    dirty,
    profile,
    config,
    startedAt,
  });
  return { id, dir, sha, profile, stages: [], started: Date.now(), env };
}

export function recordLine(testRun, line) {
  const safe = redact(line);
  appendFileSync(path.join(testRun.dir, "logs/run.log"), `${safe}\n`);
  const event = parseStageLine(safe);
  if (!event) return safe;
  const status = {
    RUN: "running",
    PASS: "passed",
    FAIL: "failed",
    BLOCKED: "blocked",
    REMOTE: "remote-only",
    SKIP: "skipped",
  }[event.status];
  const known = testRun.stages.findLast((stage) => stage.name === event.name);
  const next = { name: event.name, status, durationMs: Math.round(event.seconds * 1000) };
  if (known?.status === "running") Object.assign(known, next);
  else testRun.stages.push(next);
  return safe;
}

function* specsOf(suite) {
  yield* suite.specs ?? [];
  for (const child of suite.suites ?? []) yield* specsOf(child);
}

export function browserFailures(reports) {
  const specs = new Map();
  for (const report of reports)
    for (const suite of report.suites ?? [])
      for (const spec of specsOf(suite)) {
        const key = `${spec.file}:${spec.line} ${spec.title}`;
        const known = specs.get(key) ?? { spec, results: [] };
        known.results.push(...(spec.tests ?? []).flatMap((test) => test.results));
        specs.set(key, known);
      }
  return [...specs].flatMap(([title, { spec, results }]) => {
    const bad = results.filter((result) =>
      ["failed", "timedOut", "interrupted"].includes(result.status),
    );
    if (!bad.length) return [];
    return {
      title,
      status: results.some((result) => result.status === "passed") ? "flaky" : "failed",
      errors: bad.map((result) => redact(result.error?.message ?? result.status)),
      attachments: bad.flatMap((result) =>
        (result.attachments ?? []).map((item) => item.path).filter(Boolean),
      ),
      reproduce: `pnpm exec playwright test ${spec.file}:${spec.line} --project=webkit --retries=0 --repeat-each=10`,
    };
  });
}

async function failuresIn(dir) {
  const files = await readdir(dir);
  const read = (file) =>
    readFile(path.join(dir, file), "utf8")
      .then(JSON.parse)
      .catch(() => ({}));

  const reports = (prefix) =>
    Promise.all(
      files.filter((file) => file.startsWith(prefix) && file.endsWith(".json")).map(read),
    );

  const [browserReports, unitReports] = await Promise.all([
    reports("playwright-"),
    reports("vitest-"),
  ]);

  const unitFailures = unitReports.flatMap(vitestFailures).map((failure) => ({
    title: redact(failure.title),
    status: "failed",
    errors: failure.errors.map((error) => redact(String(error))),
    attachments: [],
    reproduce: redact(
      "pnpm exec vitest run -- '" + path.basename(failure.file).replaceAll("'", "'\\''") + "'",
    ),
  }));

  return [...browserFailures(browserReports), ...unitFailures];
}

const BROWSER_STAGES = /WebKit|Browser stress|Unstable|Shared/;

export async function finalizeRun(testRun, outcome) {
  const failures = await failuresIn(testRun.dir);
  const onlyFlaky =
    failures.length > 0 &&
    failures.every((item) => item.status === "flaky") &&
    testRun.stages.every((item) => item.status !== "failed" || BROWSER_STAGES.test(item.name));
  const result = outcome === "failed" && onlyFlaky ? "flaky" : outcome;
  const stages = testRun.stages.map((stage) =>
    stage.status === "running"
      ? { ...stage, status: result === "cancelled" ? "cancelled" : "failed" }
      : stage,
  );
  const summary = {
    result,
    durationMs: Date.now() - testRun.started,
    stages,
    failures,
    completedAt: new Date().toISOString(),
  };
  await writeJson(path.join(testRun.dir, "summary.json"), summary);
  await writeFile(path.join(testRun.dir, "report.html"), reportHtml(testRun, summary));
  await pruneRuns(testRun.env);
  return summary;
}

async function runDirectories(env) {
  const root = reportsRoot(env);
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const owned = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && RUN_ID.test(entry.name))
      .map(async (entry) => {
        const manifest = await readFile(path.join(root, entry.name, "manifest.json"), "utf8")
          .then(JSON.parse)
          .catch(() => null);
        return manifest?.id === entry.name ? entry.name : null;
      }),
  );
  return owned.filter(Boolean).sort();
}

export async function latestRun(env = process.env) {
  const newest = (await runDirectories(env)).at(-1);
  if (!newest) return null;
  const dir = path.join(reportsRoot(env), newest);
  const read = (file) =>
    readFile(path.join(dir, file), "utf8")
      .then(JSON.parse)
      .catch(() => null);
  const [manifest, summary] = await Promise.all([read("manifest.json"), read("summary.json")]);
  return { dir, manifest, summary };
}

export async function pruneRuns(env = process.env, keep = KEPT_RUNS) {
  const entries = await runDirectories(env);
  for (const entry of entries.slice(0, Math.max(0, entries.length - keep)))
    await rm(path.join(reportsRoot(env), entry), { recursive: true, force: true });
}
