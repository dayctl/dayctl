import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanEnvironment } from "./environment.mjs";
import { run } from "./process.mjs";
import { applyLine, createViewModel, renderRows } from "./view.mjs";

const cli = path.resolve("scripts/ci/cli.mjs");
let directory;

beforeAll(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "dayctl-cli-test-"));
});

afterAll(() => rm(directory, { recursive: true, force: true }));

const invoke = (args) =>
  promisify(execFile)(process.execPath, [cli, "test", ...args], {
    env: { ...process.env, DAYCTL_REPORTS_DIR: path.join(directory, "reports") },
  }).then(
    (result) => ({ code: 0, ...result }),
    (error) => ({ code: error.code, stdout: error.stdout, stderr: error.stderr }),
  );

describe("./test without a terminal", () => {
  it("prints usage and fails when no command is given", async () => {
    const result = await invoke([]);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain("Usage: ./test");
  });

  it.each([["bogus"], ["ci", "--skip"], ["quick", "--force"], ["constructor"]])(
    "rejects %s",
    async (...args) => {
      expect((await invoke(args)).code).toBe(1);
    },
  );

  it("succeeds when there is no report yet", async () => {
    const result = await invoke(["report"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("No diagnostic reports yet");
  });
});

describe("./test plan", () => {
  it("describes the plan without creating a diagnostic report", async () => {
    const reports = path.join(directory, "plan-reports");
    const result = await promisify(execFile)(process.execPath, [cli, "test", "plan"], {
      env: { ...process.env, DAYCTL_REPORTS_DIR: reports },
    });
    expect(result.stdout).toMatch(/macOS runner needed|No macOS runner needed/);
    expect(result.stdout).toMatch(/required|skipped/);
    await expect(readFile(path.join(reports, "manifest.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects an unrecognized option instead of silently ignoring it", async () => {
    expect((await invoke(["plan", "--bogus"])).code).toBe(1);
  });
});

describe("./test affected", () => {
  it("is a recognized subcommand distinct from plan and quick", async () => {
    expect((await invoke(["affected", "--bogus"])).code).toBe(1);
    expect((await invoke(["bogus-affected-typo"])).code).toBe(1);
  });
});

describe("child processes", () => {
  it("does not pass credentials or application state to isolated runs", () => {
    const names = ["GH_TOKEN", "APPLE_PASSWORD", "AWS_ACCESS_KEY_ID", "SSH_AUTH_SOCK"];
    const previous = names.map((name) => [name, process.env[name]]);
    for (const name of names) process.env[name] = "secret";
    const env = cleanEnvironment("/temp");
    for (const [name, value] of previous)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    for (const name of names) expect(env[name]).toBeUndefined();
    expect(env.HOME).toBe("/temp/home");
  });

  it("reports a non-zero exit and kills a command that exceeds its timeout", async () => {
    const failed = await run(process.execPath, ["-e", "process.exit(3)"], { inherit: false });
    expect(failed.code).toBe(3);
    const slow = await run(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
      inherit: false,
      timeout: 200,
    });
    expect(slow.code).toBe(124);
  });

  it("cleans up the checkout and exits 130 when interrupted", async () => {
    const repository = path.join(directory, "repository");
    await mkdir(repository);
    const git = (...args) => run("git", args, { cwd: repository, inherit: false });
    await git("init", "-q");
    await git(
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.invalid",
      "commit",
      "-qm",
      "a",
      "--allow-empty",
    );
    const marker = path.join(directory, "checkout");
    const script = path.join(directory, "interrupt.mjs");
    await writeFile(
      script,
      `import { writeFileSync } from "node:fs";
import { withWorktree } from ${JSON.stringify(path.resolve("scripts/ci/workspace.mjs"))};
await withWorktree(${JSON.stringify(repository)}, "HEAD", async ({ worktree }) => {
  writeFileSync(${JSON.stringify(marker)}, worktree);
  process.kill(process.pid, "SIGINT");
  await new Promise((resolve) => setTimeout(resolve, 100));
}).catch(() => undefined);
`,
    );
    await chmod(script, 0o700);
    const result = await run(process.execPath, [script], { inherit: false });
    expect(result.code).toBe(130);
    await expect(readFile(await readFile(marker, "utf8"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect((await git("worktree", "list")).stdout.trim().split("\n")).toHaveLength(1);
  });
});

describe("terminal view", () => {
  it("tracks stage status and live browser progress", () => {
    const model = createViewModel();
    for (const line of [
      "[RUN] WebKit browser smoke tests",
      "Running 74 tests using 1 worker",
      "  ✓   48 [webkit] › a.pw.ts:1:1 › ok (1.0s)",
    ])
      applyLine(model, line, 0);
    expect(renderRows(model, 2000)[0]).toMatch(/RUN.*WebKit browser smoke tests.*2\.0s.*48\/74/);
    applyLine(model, "[FAIL] WebKit browser smoke tests (3.0s)", 3000);
    expect(renderRows(model)).toHaveLength(1);
    expect(renderRows(model)[0]).toContain("FAIL");
    applyLine(model, "Reusing the successful validation record for abc.", 3000);
    expect(model.notes).toEqual(["Reusing the successful validation record for abc."]);
  });

  it("renders a skipped stage without a failure or a duration", () => {
    const model = createViewModel();
    applyLine(model, "[SKIP] Native Rust (no relevant changes)", 0);
    const [row] = renderRows(model);
    expect(row).toContain("SKIP");
    expect(row).toContain("Native Rust (no relevant changes)");
    expect(model.failures).toEqual([]);
  });
});
