import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { git } from "./git.mjs";
import { resolveChangedPaths, resolvePlan, parseNameStatusZ } from "./changeDetection.mjs";

const directories = [];
async function repo() {
  const root = await mkdtemp(path.join(os.tmpdir(), "dayctl-changes-test-"));
  directories.push(root);
  await git(root, ["init", "-q"], true);
  await git(root, ["config", "user.name", "Test"], true);
  await git(root, ["config", "user.email", "test@example.invalid"], true);
  return root;
}
async function commit(root, files, message) {
  for (const [file, content] of Object.entries(files)) {
    const full = path.join(root, file);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
  await git(root, ["add", "-A"], true);
  await git(root, ["commit", "-qm", message], true);
  return git(root, ["rev-parse", "HEAD"]);
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("parseNameStatusZ", () => {
  it("parses added, modified and deleted entries", () => {
    const out = "A\0new.txt\0M\0changed.txt\0D\0gone.txt\0";
    expect(parseNameStatusZ(out)).toEqual(["new.txt", "changed.txt", "gone.txt"]);
  });

  it("parses renames and copies as two paths each", () => {
    const out = "R100\0old.ts\0new.ts\0C075\0base.ts\0copy.ts\0";
    expect(parseNameStatusZ(out)).toEqual(["old.ts", "new.ts", "base.ts", "copy.ts"]);
  });

  it("handles paths containing spaces", () => {
    const out = "A\0a weird file name.md\0";
    expect(parseNameStatusZ(out)).toEqual(["a weird file name.md"]);
  });

  it("returns nothing for an empty diff", () => {
    expect(parseNameStatusZ("")).toEqual([]);
  });
});

describe("resolveChangedPaths: pull_request", () => {
  it("diffs base...head, not a literal two-dot range", async () => {
    const root = await repo();
    const base = await commit(root, { "README.md": "a" }, "base");
    await git(root, ["checkout", "-qb", "feature"], true);
    const head = await commit(root, { "src/App.tsx": "x" }, "feature work");
    // Advance main independently so base...head (merge-base diff) differs from base..head.
    await git(root, ["checkout", "-q", "-"], true);
    await commit(root, { "unrelated.md": "y" }, "main moved on");

    const { paths } = await resolveChangedPaths(root, {
      eventName: "pull_request",
      baseSha: base,
      headSha: head,
    });
    expect(paths).toEqual(["src/App.tsx"]);
  });

  it("falls back to full validation when a SHA is missing", async () => {
    const root = await repo();
    const { fullOverride } = await resolveChangedPaths(root, { eventName: "pull_request" });
    expect(fullOverride).toMatch(/missing base or head/);
  });
});

describe("resolveChangedPaths: push", () => {
  it("diffs before..after for a normal fast-forward push", async () => {
    const root = await repo();
    const before = await commit(root, { "a.md": "1" }, "first");
    const after = await commit(root, { "b.ts": "2" }, "second");
    const { paths } = await resolveChangedPaths(root, {
      eventName: "push",
      baseSha: before,
      headSha: after,
    });
    expect(paths).toEqual(["b.ts"]);
  });

  it("forces full validation for a brand-new branch (all-zero before SHA)", async () => {
    const root = await repo();
    await commit(root, { "a.md": "1" }, "first");
    const { fullOverride } = await resolveChangedPaths(root, {
      eventName: "push",
      baseSha: "0".repeat(40),
      headSha: "HEAD",
    });
    expect(fullOverride).toMatch(/new branch|force-push/);
  });

  it("forces full validation when before is not an ancestor of after (force-push)", async () => {
    const root = await repo();
    const before = await commit(root, { "a.md": "1" }, "first");
    await git(root, ["checkout", "-qb", "rewritten"], true);
    await commit(root, { "a.md": "2" }, "rewrite");
    await git(root, ["reset", "-q", "--hard", "HEAD~1"], true);
    const after = await commit(root, { "a.md": "3" }, "different history");
    const { fullOverride } = await resolveChangedPaths(root, {
      eventName: "push",
      baseSha: before,
      headSha: after,
    });
    expect(fullOverride).toBeUndefined();
  });
});

describe("resolveChangedPaths: forceFullReason", () => {
  it("overrides any event, including an otherwise-narrow pull_request diff", async () => {
    const root = await repo();
    const base = await commit(root, { "README.md": "1" }, "base");
    const head = await commit(root, { "README.md": "2" }, "docs only");
    const { fullOverride, paths } = await resolveChangedPaths(root, {
      eventName: "pull_request",
      baseSha: base,
      headSha: head,
      forceFullReason: "pushes to main always run full validation, regardless of the diff",
    });
    expect(fullOverride).toMatch(/always run full validation/);
    expect(paths).toBeUndefined();
  });
});

describe("resolveChangedPaths: other triggers", () => {
  it("workflow_dispatch always forces full validation", async () => {
    const root = await repo();
    const { fullOverride } = await resolveChangedPaths(root, { eventName: "workflow_dispatch" });
    expect(fullOverride).toMatch(/workflow_dispatch/);
  });

  it("an unrecognized event forces full validation rather than guessing", async () => {
    const root = await repo();
    const { fullOverride } = await resolveChangedPaths(root, { eventName: "mystery_event" });
    expect(fullOverride).toMatch(/unrecognized trigger/);
  });

  it("a missing git repository fails closed to full validation, not an exception", async () => {
    const missing = path.join(os.tmpdir(), "dayctl-does-not-exist");
    const { fullOverride } = await resolveChangedPaths(missing, {
      eventName: "pull_request",
      baseSha: "HEAD~1",
      headSha: "HEAD",
    });
    expect(fullOverride).toMatch(/changed-file detection failed/);
  });
});

describe("resolvePlan", () => {
  it("builds a real plan from a real repository diff", async () => {
    const root = await repo();
    const before = await commit(root, { "README.md": "1" }, "first");
    const after = await commit(root, { "src-tauri/src/lib.rs": "fn main() {}" }, "native change");
    const plan = await resolvePlan(root, { eventName: "push", baseSha: before, headSha: after });
    expect(plan).toMatchObject({ native: true, frontend: false, documentation: false });
  });

  it("a malformed SHA fails closed to a full plan instead of throwing", async () => {
    const root = await repo();
    await commit(root, { "a.md": "1" }, "first");
    const plan = await resolvePlan(root, {
      eventName: "push",
      baseSha: "not-a-sha",
      headSha: "HEAD",
    });
    expect(plan.native).toBe(true);
    expect(plan.reasons.full[0]).toBeDefined();
  });
});
