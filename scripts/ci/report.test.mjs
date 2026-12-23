import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createRun as createReportRun,
  finalizeRun,
  latestRun,
  pruneRuns,
  recordLine,
  redact,
} from "./report.mjs";

const createRun = (root, options) =>
  createReportRun(root, {
    ...options,
    toolVersions: ["node-test", "pnpm-test", "rustc-test", "xcode-test"],
  });

const directories = new Set();

async function env() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dayctl-reports-test-"));
  directories.add(dir);
  return { DAYCTL_REPORTS_DIR: dir, API_TOKEN: "hidden", CI: "true" };
}

afterEach(async () => {
  await Promise.all([...directories].map((dir) => rm(dir, { recursive: true, force: true })));
  directories.clear();
});

const json = async (dir, file) => JSON.parse(await readFile(path.join(dir, file), "utf8"));

const browserReport = (status, results) => ({
  suites: [{ specs: [{ file: "a.pw.ts", line: 3, title: "t", tests: [{ status, results }] }] }],
});

describe("diagnostic reports", () => {
  it("keeps only allow-listed environment variables", async () => {
    const testRun = await createRun(process.cwd(), { profile: "ci", env: await env() });
    const environment = await json(testRun.dir, "environment.json");
    expect(environment.env).toEqual({ CI: "true" });
  });

  it("retains stages and marks an unfinished one after a failure", async () => {
    const testRun = await createRun(process.cwd(), { profile: "ci", env: await env() });
    for (const line of ["[RUN] one", "[PASS] one (1.5s)", "[RUN] two"]) recordLine(testRun, line);
    const summary = await finalizeRun(testRun, "failed");
    expect(summary.stages.map((stage) => [stage.name, stage.status])).toEqual([
      ["one", "passed"],
      ["two", "failed"],
    ]);
    expect(await readFile(path.join(testRun.dir, "logs/run.log"), "utf8")).toContain("[RUN] two");
    expect(await readFile(path.join(testRun.dir, "report.html"), "utf8")).toContain("failed");
  });

  it("classifies a run whose only failures passed on retry as flaky", async () => {
    const testRun = await createRun(process.cwd(), { profile: "ci", env: await env() });
    await writeFile(
      path.join(testRun.dir, "playwright-webkit.json"),
      JSON.stringify(
        browserReport("flaky", [
          { status: "failed", error: { message: "boom token=abc123" } },
          { status: "passed" },
        ]),
      ),
    );
    const summary = await finalizeRun(testRun, "failed");
    expect(summary.result).toBe("flaky");
    expect(summary.failures[0].errors).toEqual(["boom token=[redacted]"]);
  });

  it("calls a test flaky when repeats disagree across rounds, unless a unit stage failed", async () => {
    const testEnv = await env();
    for (const [stage, expected] of [
      ["Browser stress (contended, 5x)", "flaky"],
      ["Shuffled unit tests (seed 1)", "failed"],
    ]) {
      const testRun = await createRun(process.cwd(), { profile: "stress", env: testEnv });
      for (const [file, status] of [
        ["playwright-a.json", "passed"],
        ["playwright-b.json", "failed"],
      ])
        await writeFile(
          path.join(testRun.dir, file),
          JSON.stringify(browserReport(status, [{ status }])),
        );
      recordLine(testRun, `[FAIL] ${stage} (1.0s)`);
      const summary = await finalizeRun(testRun, "failed");
      expect(summary.result).toBe(expected);
      expect(summary.failures).toHaveLength(1);
    }
  });

  it("never turns a cancelled run into a pass", async () => {
    const testRun = await createRun(process.cwd(), { profile: "ci", env: await env() });
    recordLine(testRun, "[RUN] one");
    const summary = await finalizeRun(testRun, "cancelled");
    expect(summary.stages[0].status).toBe("cancelled");
  });

  it("redacts common credential shapes", () => {
    expect(redact("Authorization: Bearer abcdefgh12345")).not.toContain("abcdefgh");
    expect(redact("https://user:pass@example.invalid/x")).not.toContain("pass@");
  });

  it("preserves directories without a matching run manifest", async () => {
    const testEnv = await env();
    const foreign = "2026-01-01T00-00-00-000Z-123-abcdef0";
    await mkdir(path.join(testEnv.DAYCTL_REPORTS_DIR, foreign));
    const testRun = await createRun(process.cwd(), {
      profile: "ci",
      env: testEnv,
    });
    await finalizeRun(testRun, "passed");
    await pruneRuns(testEnv, 0);
    expect(await readdir(testEnv.DAYCTL_REPORTS_DIR)).toEqual([foreign]);
  });

  it("returns the newest run and prunes only its own run directories", async () => {
    const testEnv = await env();
    await writeFile(path.join(testEnv.DAYCTL_REPORTS_DIR, "keep.txt"), "user file");
    for (let index = 0; index < 3; index += 1) {
      const testRun = await createRun(process.cwd(), {
        profile: `run-${index}`,
        env: testEnv,
      });
      await finalizeRun(testRun, "passed");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect((await latestRun(testEnv)).manifest.profile).toBe("run-2");
    await pruneRuns(testEnv, 1);
    expect(await readdir(testEnv.DAYCTL_REPORTS_DIR)).toHaveLength(2);
  });
});
