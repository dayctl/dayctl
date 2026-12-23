import { describe, expect, it } from "vitest";
import { DEFAULT_BUDGET_MINUTES, classifyResults, parseStressArgs } from "./stress.mjs";

const reportOf = (statuses) => ({
  suites: [
    {
      specs: [
        {
          file: "x.pw.ts",
          title: "flakes",
          tests: statuses.map((status) => ({ results: [{ status }] })),
        },
      ],
      suites: [{ specs: [{ file: "y.pw.ts", title: "nested", tests: [] }] }],
    },
  ],
});

describe("stress", () => {
  it.each([
    [["passed", "passed"], "passed"],
    [["failed", "timedOut"], "failed"],
    [["passed", "failed", "passed"], "flaky"],
    [["interrupted", "interrupted"], "cancelled"],
    [["skipped"], "blocked"],
  ])("classifies %j as %s", (statuses, expected) => {
    expect(classifyResults(reportOf(statuses))[0].status).toBe(expected);
  });

  it("walks nested suites", () => {
    expect(classifyResults(reportOf(["passed"]))).toHaveLength(2);
  });

  it("parses repeat, filters, seed and tree mode", () => {
    expect(
      parseStressArgs([
        "--repeat",
        "10",
        "--filter",
        "a",
        "--filter",
        "b",
        "--seed",
        "7",
        "--tree",
      ]),
    ).toEqual({ repeat: 10, filters: ["a", "b"], seed: 7, tree: true, budget: 15 });
  });

  it("bounds an unattended run by default so it cannot run for hours", () => {
    expect(parseStressArgs([]).budget).toBe(DEFAULT_BUDGET_MINUTES);
    expect(DEFAULT_BUDGET_MINUTES).toBeLessThanOrEqual(15);
  });

  it.each([
    ["--repeat", "0"],
    ["--repeat", "many"],
    ["--filter", "--headed"],
    ["--budget", "0"],
    ["--budget", "999"],
    ["--bogus"],
  ])("rejects %s", (...args) => {
    expect(() => parseStressArgs(args)).toThrow();
  });
});
