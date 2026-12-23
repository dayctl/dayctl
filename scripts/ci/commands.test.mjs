import { describe, expect, it } from "vitest";
import { describeCapacity, saturation } from "./commands.mjs";

const silent = async () => ({ code: 1, stdout: "", stderr: "" });

describe("capacity reporting", () => {
  it("expresses load as a fraction of available cores", () => {
    expect(saturation(5, 10)).toBe(0.5);
    expect(saturation(20, 10)).toBe(2);
    expect(saturation(1, 0)).toBe(0);
  });

  it("warns that measurements are untrustworthy while oversubscribed", async () => {
    expect((await describeCapacity({ exec: silent, load: 999 })).join("\n")).toContain(
      "not trustworthy",
    );
    expect((await describeCapacity({ exec: silent, load: 0.1 })).join("\n")).not.toContain(
      "not trustworthy",
    );
  });

  it("reports competing test processes that would distort a run", async () => {
    const exec = async (command) =>
      command === "pgrep" ? { code: 0, stdout: "101\n202\n" } : silent();
    expect((await describeCapacity({ exec })).join("\n")).toContain(
      "2 Playwright or Vitest processes already running",
    );
  });

  it("stays usable when the capacity probes are unavailable", async () => {
    const lines = await describeCapacity({
      exec: async () => {
        throw new Error("pgrep missing");
      },
    });
    expect(lines.some((line) => line.startsWith("CPU cores:"))).toBe(true);
    expect(lines.join("\n")).not.toContain("already running");
  });
});
