import { describe, expect, it } from "vitest";
import { vitestExecutedCount, vitestFailures } from "./vitestReport.mjs";

describe("Vitest diagnostics", () => {
  it("counts executed tests but not skipped tests", () => {
    expect(
      vitestExecutedCount({
        testResults: [
          {
            assertionResults: [
              { status: "passed" },
              { status: "failed" },
              { status: "skipped" },
              { status: "pending" },
              { status: "todo" },
            ],
          },
        ],
      }),
    ).toBe(2);
  });

  it("returns zero for an empty report", () => {
    expect(vitestExecutedCount({ testResults: [] })).toBe(0);
  });

  it("extracts assertion failures", () => {
    expect(
      vitestFailures({
        testResults: [
          {
            name: "/test/example.test.ts",
            assertionResults: [
              {
                status: "failed",
                fullName: "example fails",
                failureMessages: ["Expected true"],
              },
            ],
          },
        ],
      }),
    ).toEqual([
      {
        file: "/test/example.test.ts",
        title: "example fails",
        errors: ["Expected true"],
      },
    ]);
  });

  it("reports suite failures without assertions", () => {
    expect(
      vitestFailures({
        testResults: [
          {
            name: "broken.test.ts",
            status: "failed",
            message: "Import failed",
            assertionResults: [],
          },
        ],
      })[0].errors,
    ).toEqual(["Import failed"]);
  });
});
