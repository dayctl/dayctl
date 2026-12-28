import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sha, tag, answers, draft } from "./localRelease.testSupport.mjs";

const mocks = vi.hoisted(() => ({
  repository: {},
  tagged: "",
  answer: "",
  client: {},
  ci: vi.fn(),
  unpublished: vi.fn(),
  runs: vi.fn(),
  verify: vi.fn(),
  run: vi.fn(),
  build: vi.fn(),
  bridge: vi.fn(),
  stage: vi.fn(),
  credentials: vi.fn(),
}));

vi.mock("../ci/git.mjs", () => ({
  repositoryState: async () => mocks.repository,
  git: async (root, args) => {
    if (args[0] !== "rev-parse") return "";
    if (!mocks.tagged) throw new Error("missing");
    return mocks.tagged;
  },
}));

vi.mock("../ci/process.mjs", () => ({ run: mocks.run }));
vi.mock("../ci/validate-tag.mjs", () => ({ validateReleaseTag: async () => {} }));
vi.mock("../ci/prompt.mjs", () => ({ ask: async () => mocks.answer, confirm: vi.fn() }));
vi.mock("../ci/release.mjs", () => ({
  githubRepository: async () => "dayctl/dayctl",
  requireRemoteCi: mocks.ci,
  requireUnpublishedRelease: mocks.unpublished,
  releaseRuns: mocks.runs,
}));

vi.mock("./githubReleases.mjs", () => ({ githubReleases: () => mocks.client }));
vi.mock("./verify-release.mjs", () => ({ verifyDraft: mocks.verify }));
vi.mock("./bridgeArtifact.mjs", () => ({ createBridge: mocks.bridge }));
vi.mock("./credentials.mjs", () => ({ releaseCredentials: mocks.credentials }));
vi.mock("./localBuild.mjs", () => ({ buildTarget: mocks.build }));
vi.mock("../ci/environment.mjs", () => ({
  inspectEnvironment: async () => ({ failures: [] }),
  preferCargoHomeTools: () => {},
}));

vi.mock("./publishDraft.mjs", async (original) => ({
  ...(await original()),
  stageRelease: mocks.stage,
}));

const { releaseContext } = await import("./releaseContext.mjs");
const { releasePublish } = await import("./localPublish.mjs");
const { main } = await import("../ci/cli.mjs");
let root;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "dayctl-local-release-test-"));
  await mkdir(join(root, "src-tauri/target/release-local", tag, "staged"), { recursive: true });
  await writeFile(join(root, "package.json"), JSON.stringify({ version: "1.2.3" }));
  await writeFile(
    join(root, "CHANGELOG.md"),
    "# Changelog\n\n## Unreleased\n\n## 1.2.3\n\n- **Fixed:** Something.\n",
  );
  await writeFile(
    join(root, "src-tauri/tauri.macos.conf.json"),
    JSON.stringify({ plugins: { updater: { pubkey: "key" } } }),
  );
  Object.assign(mocks, { repository: { sha, dirty: false }, tagged: sha, answer: tag });
  mocks.client = {
    tagCommit: async () => sha,
    findByTag: async () => draft,
    get: async () => draft,
    publish: vi.fn(async () => ({ draft: false, html_url: "url" })),
  };
  for (const mock of [mocks.ci, mocks.unpublished]) mock.mockReset().mockResolvedValue();
  mocks.runs.mockReset().mockResolvedValue([]);
  mocks.run.mockReset().mockImplementation(async (name, args) => ({
    code: 0,
    stdout: `${answers(args)}\n`,
  }));
  mocks.build.mockReset().mockResolvedValue("reused");
  mocks.credentials
    .mockReset()
    .mockResolvedValue({ signing: {}, google: {}, microsoft: "microsoft-id" });
  for (const mock of [mocks.bridge, mocks.stage]) mock.mockReset().mockResolvedValue();
  mocks.verify.mockReset().mockResolvedValue(draft);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => rm(root, { recursive: true, force: true }));

describe("release preconditions", () => {
  it("describes a clean, tagged and unpublished release", async () => {
    await expect(releaseContext(root)).resolves.toMatchObject({
      identity: { origin: "local", repository: "dayctl/dayctl", sha, tag },
      version: "1.2.3",
      notes: "- **Fixed:** Something.",
    });
    expect(mocks.ci).toHaveBeenCalledWith(root, sha);
  });

  it.each([
    ["a dirty tree", () => (mocks.repository.dirty = true), "clean working tree"],
    ["a missing tag", () => (mocks.tagged = ""), "release tag first"],
    ["another commit", () => (mocks.tagged = "b".repeat(40)), "git switch --detach"],
    ["a moved tag", () => (mocks.client.tagCommit = async () => "b".repeat(40)), "never move"],
    ["failed CI", () => mocks.ci.mockRejectedValue(new Error("CI failed")), "CI failed"],
    [
      "a published release",
      () => mocks.unpublished.mockRejectedValue(new Error("immutable")),
      "immutable",
    ],
    ["an active run", () => mocks.runs.mockRejectedValue(new Error("is active")), "is active"],
  ])("refuses %s", async (_, arrange, message) => {
    arrange();
    await expect(releaseContext(root)).rejects.toThrow(message);
  });
});

describe("release publish", () => {
  it("verifies the draft against the local files before publishing it", async () => {
    await releasePublish(root, true);
    expect(mocks.verify.mock.calls[0][0]).toMatchObject({
      releaseId: 5,
      staged: join(root, "src-tauri/target/release-local", tag, "staged"),
    });
    expect(mocks.client.publish).toHaveBeenCalledWith(5);
  });

  it.each([
    ["verification fails", () => mocks.verify.mockRejectedValue(new Error("bad bytes"))],
    ["there is no draft", () => (mocks.client.findByTag = async () => null)],
    [
      "a run starts during confirmation",
      () => mocks.runs.mockResolvedValueOnce([]).mockRejectedValue(new Error("is active")),
    ],
  ])("never publishes when %s", async (_, arrange) => {
    arrange();
    await expect(releasePublish(root, true)).rejects.toThrow();
    expect(mocks.client.publish).not.toHaveBeenCalled();
  });

  it("requires a terminal and the exact tag as confirmation", async () => {
    await expect(releasePublish(root, false)).rejects.toThrow("interactive");
    for (const answer of ["", "y", "v1.2.4"]) {
      mocks.answer = answer;
      await releasePublish(root, true);
    }
    expect(mocks.client.publish).not.toHaveBeenCalled();
  });
});

describe("command line", () => {
  it.each([[["release"]], [["release", "local", "x"]], [["release", "publish", "x"]], [["ship"]]])(
    "rejects %j",
    async (args) => {
      await expect(main(args)).rejects.toThrow("Invalid command");
    },
  );

  it("lists every release command", async () => {
    await main(["help"]);
    const text = console.log.mock.calls.flat().join("\n");
    for (const name of ["patch|minor|major", "tag", "local", "publish"])
      expect(text).toContain(`release ${name}`);
    for (const name of ["doctor", "status", "homebrew"]) expect(text).toContain(`  ${name}`);
  });
});
