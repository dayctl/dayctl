import { describe, expect, it, vi } from "vitest";

const calls = [];
vi.mock("./process.mjs", () => ({
  run: async (command, args) => {
    calls.push({ command, args });
    return { code: 0, stdout: "", stderr: "" };
  },
}));

const { reapPort, validationStages } = await import("./pipeline.mjs");

describe("test server reaping", () => {
  it("kills only the processes still listening on the port it allocated", async () => {
    const killed = [];
    vi.spyOn(process, "kill").mockImplementation((pid) => killed.push(pid));
    const exec = async (command, args) => {
      expect(command).toBe("lsof");
      expect(args).toEqual(["-ti", ":4321"]);
      return { code: 0, stdout: "501\n502\n" };
    };
    expect(await reapPort(4321, { exec })).toEqual([501, 502]);
    expect(killed).toEqual([501, 502]);
    vi.restoreAllMocks();
  });

  it("does nothing without a port and tolerates an already-exited process", async () => {
    expect(await reapPort(undefined)).toEqual([]);
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw Object.assign(new Error("gone"), { code: "ESRCH" });
    });
    const exec = async () => ({ code: 0, stdout: "777\n" });
    expect(await reapPort(4321, { exec })).toEqual([777]);
    vi.restoreAllMocks();
  });

  it("reports nothing when lsof is unavailable", async () => {
    expect(
      await reapPort(4321, {
        exec: async () => {
          throw new Error("lsof missing");
        },
      }),
    ).toEqual([]);
  });
});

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
