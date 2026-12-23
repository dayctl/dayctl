import { describe, expect, it, vi } from "vitest";

const calls = [];
vi.mock("./process.mjs", () => ({
  run: async (command, args) => {
    calls.push({ command, args });
    return { code: 0, stdout: "", stderr: "" };
  },
}));

const { validationStages } = await import("./pipeline.mjs");

describe("WebKit worker configuration", () => {
  it("runs single-worker whether invoked as a standalone group or inside the full run", async () => {
    for (const group of ["webkit", null]) {
      calls.length = 0;
      const [, action] = validationStages(process.cwd(), { PLAYWRIGHT_PORT: "1" }, group).find(
        ([name]) => name === "WebKit browser smoke tests",
      );
      await action();
      const testRun = calls.find((call) => call.args.includes("test"));
      expect(testRun.args).toContain("--workers=1");
      expect(testRun.args).toContain("--fail-on-flaky-tests");
    }
  });
});
