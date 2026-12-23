import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_JOBS, aggregateFailures, assertAggregate } from "./aggregate.mjs";
import { buildPlan } from "./changePlan.mjs";
import { executePipeline, groups, validationStages } from "./pipeline.mjs";

const read = (file) => readFile(path.join(process.cwd(), file), "utf8");
const names = (group) => validationStages(process.cwd(), {}, group).map(([name]) => name);

const FULL_PLAN = buildPlan([".github/workflows/ci.yml"]); // a policy path forces every flag true
const NATIVE_ONLY_PLAN = buildPlan(["src-tauri/src/lib.rs"]);
const succeeded = (jobs = ALL_JOBS) =>
  Object.fromEntries(jobs.map((job) => [job, { result: "success" }]));

describe("validation groups", () => {
  it("keeps every mandatory stage in the full run", () => {
    expect(names()).toEqual([
      "Migration history",
      "Frontend lint",
      "Formatting",
      "Documentation links",
      "TypeScript",
      "Application tests",
      "Infrastructure tests",
      "Distribution tests",
      "Production frontend build",
      "Rust dependency preparation",
      "License policy and resources",
      "Rust formatting",
      "Rust Clippy",
      "Rust tests",
      "WebKit browser smoke tests",
    ]);
  });

  it("covers the full run with the union of the groups", () => {
    expect(new Set(groups.flatMap((group) => names(group)))).toEqual(new Set(names()));
  });

  it("builds the frontend once before Rust license generation", () => {
    const rust = names("rust");
    expect(rust.filter((name) => name === "Production frontend build")).toHaveLength(1);
    expect(rust.indexOf("Production frontend build")).toBeLessThan(
      rust.indexOf("License policy and resources"),
    );
    expect(names("frontend")).not.toContain("Production frontend build");
  });

  it("rejects unknown groups and partial release validation", async () => {
    for (const [profile, group] of [
      ["checks", "everything"],
      ["release-equivalent", "frontend"],
    ])
      await expect(executePipeline(process.cwd(), profile, {}, group)).rejects.toThrow(
        /Unknown (validation group|pipeline profile)/,
      );
  });
});

describe("aggregate check: fail-closed under a change plan", () => {
  it("passes when every job required by a full plan succeeded", () => {
    expect(aggregateFailures(succeeded(), FULL_PLAN)).toEqual([]);
  });

  it("passes when a native-only plan's optional jobs are skipped", () => {
    const needs = {
      ...succeeded(["plan", "native"]),
      migrations: { result: "skipped" },
      frontend: { result: "skipped" },
      browser: { result: "skipped" },
      "dependency-review": { result: "skipped" },
    };
    expect(aggregateFailures(needs, NATIVE_ONLY_PLAN)).toEqual([]);
  });

  it.each(["failure", "cancelled", "skipped", "timeout", "abandoned"])(
    "fails when a required job is %s",
    (result) => {
      for (const job of ALL_JOBS)
        expect(aggregateFailures({ ...succeeded(), [job]: { result } }, FULL_PLAN)).toEqual([
          `${job}: ${result}`,
        ]);
    },
  );

  it("fails when a job the plan excused is unsuccessful but not skipped", () => {
    const needs = {
      ...succeeded(["plan", "native"]),
      migrations: { result: "skipped" },
      frontend: { result: "failure" },
      browser: { result: "skipped" },
      "dependency-review": { result: "skipped" },
    };
    expect(aggregateFailures(needs, NATIVE_ONLY_PLAN)).toEqual(["frontend: failure (unexpected)"]);
  });

  it("fails on a missing required job and on an unexpected failure outside the known job set", () => {
    expect(aggregateFailures({ ...succeeded(), extra: { result: "failure" } }, FULL_PLAN)).toEqual([
      "extra: failure (unexpected)",
    ]);
    expect(aggregateFailures({}, FULL_PLAN).length).toBe(ALL_JOBS.length);
  });

  it("the plan job itself is always required, regardless of what the plan says", () => {
    expect(aggregateFailures({ ...succeeded(), plan: { result: "skipped" } }, FULL_PLAN)).toEqual([
      "plan: skipped",
    ]);
  });

  it("assertAggregate rejects a missing or malformed change plan rather than defaulting to lenient", () => {
    expect(() => assertAggregate(JSON.stringify(succeeded()), "")).toThrow("Change plan");
    expect(() => assertAggregate(JSON.stringify(succeeded()), "{not json")).toThrow(
      "Change plan is not valid JSON",
    );
    expect(() =>
      assertAggregate(JSON.stringify(succeeded()), JSON.stringify({ schema: 1 })),
    ).toThrow("Change plan is missing, invalid or inconsistent");
  });

  it("assertAggregate passes for a valid plan with every required job successful", () => {
    expect(() =>
      assertAggregate(JSON.stringify(succeeded()), JSON.stringify(FULL_PLAN)),
    ).not.toThrow();
  });

  it("assertAggregate reports every unmet job in one message", () => {
    expect(() => assertAggregate("{}", JSON.stringify(FULL_PLAN))).toThrow(
      "Required jobs did not succeed",
    );
  });
});

describe("workflows", () => {
  it("runs every group and aggregates it under the required check name", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    for (const group of groups) {
      const job = ["rust", "webkit"].includes(group) ? "native" : group;
      expect(workflow).toContain(`\n  ${job}:\n`);
      expect(workflow).toContain(`node scripts/ci/cli.mjs pipeline checks ${group}`);
    }
    const aggregate = workflow.slice(workflow.indexOf("\n  checks:\n"));
    expect(aggregate).toContain("name: checks");
    expect(aggregate).toContain("if: always()");
    expect(aggregate).toContain(`needs: [${ALL_JOBS.join(", ")}]`);
    expect(aggregate).toContain("PLAN: ${{ needs.plan.outputs.plan }}");
    expect(workflow).toContain("cancel-in-progress: true");
  });

  it("keeps exactly one macOS job, holding only Rust validation", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const section = (name, next) =>
      workflow.slice(workflow.indexOf(`\n  ${name}:\n`), workflow.indexOf(`\n  ${next}:\n`));
    const native = section("native", "browser");
    expect(native).toContain("runs-on: macos-15");
    expect(native).toContain("pipeline checks rust");
    expect(native).not.toContain("pipeline checks webkit");
    expect(native.match(/uses: \.\/\.github\/actions\/setup/g)).toHaveLength(1);
    expect(native).not.toContain("matrix:");
    expect(workflow.match(/runs-on: macos-\d+/g)).toHaveLength(1);
  });

  it("runs the browser suite on Linux with its own system dependencies", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const browser = workflow.slice(
      workflow.indexOf("\n  browser:\n"),
      workflow.indexOf("\n  checks:\n"),
    );
    expect(browser).toContain("runs-on: ubuntu-24.04");
    expect(browser).toContain("playwright install-deps webkit");
    expect(browser).toContain("pipeline checks webkit");
    expect(browser).toContain("path: ~/.cache/ms-playwright");
    expect(browser).not.toContain("PLAYWRIGHT_SHARD");
  });

  it("diagnoses unsuccessful jobs before aggregating, read-only and non-fatal", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const checks = workflow.slice(workflow.indexOf("\n  checks:\n"));
    expect(checks).toContain("actions: read");
    expect(checks.indexOf("diagnose-run")).toBeLessThan(checks.indexOf("cli.mjs aggregate"));
    expect(checks).toMatch(/diagnose-run.*\|\| true/);
  });

  it("pins every external action to a commit", async () => {
    for (const file of [
      ".github/workflows/ci.yml",
      ".github/workflows/release.yml",
      ".github/actions/setup/action.yml",
      ".github/actions/rust/action.yml",
    ])
      for (const [, action] of (await read(file)).matchAll(/uses: (\S+)/g))
        expect(action).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40}$)/);
  });

  it("every conditional job depends only on plan, never on a sibling validation job", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    for (const job of ALL_JOBS.filter((name) => name !== "plan")) {
      const section = workflow.match(new RegExp(`^  ${job}:\\n(?:^    .*\\n|^\\n)*`, "m"))?.[0];
      expect(section).toBeDefined();
      expect(section).toMatch(/^\s+needs: \[plan\]/m);
    }
    expect(workflow).not.toMatch(/^\s+max-parallel:/m);
  });

  it("gates every conditional job on the plan job's matching output", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const gate = {
      migrations: "migrations",
      frontend: "frontend",
      native: "native",
      browser: "browser",
      "dependency-review": "dependency_review",
    };
    for (const [job, output] of Object.entries(gate)) {
      const section = workflow.match(new RegExp(`^  ${job}:\\n(?:^    .*\\n|^\\n)*`, "m"))?.[0];
      expect(section).toContain(`if: needs.plan.outputs.${output} == 'true'`);
    }
  });

  it("forces full validation on pushes to main, regardless of the diff", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const plan = workflow.slice(
      workflow.indexOf("\n  plan:\n"),
      workflow.indexOf("\n  dependency-review:\n"),
    );
    expect(plan).toContain("DAYCTL_FORCE_FULL: ${{ github.ref == 'refs/heads/main' }}");
  });

  it("the plan job checks out full history and starts for every relevant trigger", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const plan = workflow.slice(
      workflow.indexOf("\n  plan:\n"),
      workflow.indexOf("\n  dependency-review:\n"),
    );
    expect(plan).toContain("fetch-depth: 0");
    expect(plan).not.toMatch(/^\s+if:/m);
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).not.toMatch(/paths-ignore:/);
  });

  it("includes dependency review in the fail-closed aggregate", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(ALL_JOBS).toContain("dependency-review");
    expect(workflow).toContain(`needs: [${ALL_JOBS.join(", ")}]`);
    expect(workflow).toContain("if: github.event_name == 'pull_request'");
  });

  it("keeps pnpm cache inputs pinned and lockfile-based", async () => {
    const setup = await read(".github/actions/setup/action.yml");
    expect(setup).toContain("node-version: 24.24.0");
    expect(setup).toContain("pnpm12.25.1");
    expect(setup).toContain("hashFiles('pnpm-lock.yaml')");
    expect(setup).not.toContain("hashFiles('pnpm-lock.yaml', 'package.json')");
  });
});
