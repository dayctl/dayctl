import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const publish = readFileSync(".github/workflows/homebrew.yml", "utf8");
const verify = readFileSync(".github/workflows/homebrew-verify.yml", "utf8");

describe("Homebrew workflows", () => {
  it("publishes from a pinned Linux runner, never macOS", () => {
    expect(publish).toMatch(/runs-on: ubuntu-\d+\.\d+/);
    expect(publish).not.toMatch(/runs-on:.*(macos|xcode)/i);
    expect(publish).not.toMatch(/\bbrew\b/);
  });

  it("keeps release and manual triggers, read-only permissions and serialized runs", () => {
    expect(publish).toMatch(/release:\n\s+types: \[published\]/);
    expect(publish).toMatch(/workflow_dispatch:/);
    expect(publish).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(publish).not.toMatch(/contents: write/);
    expect(publish).toMatch(/cancel-in-progress: false/);
    expect(publish).toContain("!github.event.release.draft && !github.event.release.prerelease");
  });

  it("bounds the job and every step, pins actions by SHA and Node 24.24.0", () => {
    expect(publish).toMatch(/^ {4}timeout-minutes: \d+$/m);
    expect(publish).toContain("node-version: 24.24.0");
    for (const use of publish.matchAll(/uses: (\S+)/g)) expect(use[1]).toMatch(/@[a-f0-9]{40}$/);
  });

  it("passes release data via env, never interpolated into shell", () => {
    for (const run of publish.matchAll(/run: \|?\s*\n?([^\n]*)/g)) {
      expect(run[1]).not.toContain("${{");
    }
    expect(publish).toContain("RELEASE_TAG:");
  });

  it("validates, pushes and verifies the remote cask on Linux", () => {
    const order = [
      "node scripts/homebrew/update.mjs",
      "ruby -c",
      "node scripts/homebrew/commit.mjs",
      "node scripts/homebrew/verify.mjs",
    ].map((token) => publish.indexOf(token));
    expect(order.every((index) => index > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("runs macOS audit and install checks independently, trusting only the Yellowey cask", () => {
    expect(verify).toMatch(/runs-on: macos-/);
    expect(verify).toContain("brew trust --cask yllwey/tap/yellowey");
    expect(verify).toContain("brew audit --cask --strict yllwey/tap/yellowey");
    expect(verify).toContain("brew fetch --cask yllwey/tap/yellowey");
    expect(verify).toContain("CFBundleShortVersionString");
    expect(verify).not.toMatch(/HOMEBREW_TAP_TOKEN|contents: write/);
    expect(verify).not.toMatch(/xattr|quarantine/);
  });
});
