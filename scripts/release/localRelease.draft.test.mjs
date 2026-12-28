import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { writeProvenance } from "./provenance.mjs";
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

const { releasePublish } = await import("./localPublish.mjs");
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

describe("release publish", () => {
  describe("of a draft that GitHub built", () => {
    const success = { runId: "2", runAttempt: 1, conclusion: "success" };
    const download = (record = {}) =>
      mocks.run.mockImplementation(async (name, args) => {
        if (args[1] !== "download") return { code: 0, stdout: "token\n" };
        const directory = args.at(-1);
        const target = macOSArtifacts("1.2.3").find((item) =>
          args.includes(`release-${item.suffix}`),
        );
        const files = [target.dmg, target.archive, target.signature];
        for (const file of files) await writeFile(join(directory, file), file);
        const identity = { origin: "github", repository: "dayctl/dayctl", sha, tag, ...success };
        await writeProvenance(directory, { identity: { ...identity, ...record }, target, files });
        return { code: 0, stdout: "" };
      });

    beforeEach(() => rm(join(root, "src-tauri/target"), { recursive: true }));

    it("compares the draft with the files of the latest successful run", async () => {
      mocks.runs.mockResolvedValue([success]);
      download();
      await releasePublish(root, true);
      const { staged, githubFiles } = mocks.verify.mock.calls[0][0];
      expect(staged).toBeUndefined();
      expect(Object.keys(githubFiles)).toHaveLength(6);
      expect(mocks.client.publish).toHaveBeenCalledOnce();
    });

    it.each([
      ["there was no run", []],
      ["a newer run failed", [{ ...success, runId: "3", conclusion: "failure" }, success]],
    ])("refuses when %s", async (_, runs) => {
      mocks.runs.mockResolvedValue(runs);
      download();
      await expect(releasePublish(root, true)).rejects.toThrow("did not succeed");
      expect(mocks.verify).not.toHaveBeenCalled();
    });

    it("refuses files of another run and files GitHub no longer keeps", async () => {
      mocks.runs.mockResolvedValue([success]);
      download({ runId: "1" });
      await expect(releasePublish(root, true)).rejects.toThrow("provenance");
      mocks.run.mockImplementation(async (name, args) =>
        args[1] === "download" ? { code: 1, stdout: "" } : { code: 0, stdout: "token\n" },
      );
      await expect(releasePublish(root, true)).rejects.toThrow("no longer has");
      expect(mocks.client.publish).not.toHaveBeenCalled();
    });
  });
});
