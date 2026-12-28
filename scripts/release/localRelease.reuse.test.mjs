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

const { releaseLocal } = await import("./localRelease.mjs");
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

describe("release local with reused builds", () => {
  const architecture = Object.getOwnPropertyDescriptor(process, "arch");
  const changes = [];
  const dirty = () => (mocks.repository = { sha, dirty: true });

  beforeEach(() => {
    Object.defineProperty(process, "arch", { ...architecture, value: "arm64" });
    changes.length = 0;
    Object.assign(mocks.client, {
      findByTag: async () => ({ ...draft, assets: [{ id: 1 }] }),
      updateBody: async () => (changes.push("update"), { ...draft, assets: [{ id: 1 }] }),
      deleteAsset: async () => changes.push("delete"),
      upload: async () => changes.push("upload"),
    });
  });
  afterEach(() => Object.defineProperty(process, "arch", architecture));

  it("uploads and verifies a draft", async () => {
    await releaseLocal(root, false);
    expect(changes).toEqual(["update", "delete", ...Array(9).fill("upload")]);
    expect(mocks.verify).toHaveBeenCalledOnce();
    expect(mocks.credentials.mock.calls[0][0].productionClientId).toBe("production-id");
    expect(mocks.credentials.mock.calls[0][0].microsoftClientId).toBe("microsoft-id");
    expect(mocks.build.mock.calls.every(([target]) => target.microsoft === "microsoft-id")).toBe(
      true,
    );
  });

  it("stops before credentials when GitHub does not return the client ID", async () => {
    mocks.run.mockImplementation(async (name, args) => ({
      code: args.join(" ").includes("GOOGLE_OAUTH_CLIENT_ID") ? 1 : 0,
      stdout: `${answers(args)}\n`,
    }));
    await expect(releaseLocal(root, false)).rejects.toThrow("GOOGLE_OAUTH_CLIENT_ID");
    expect(mocks.credentials).not.toHaveBeenCalled();
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it("stops when GitHub cannot say whether a Microsoft client ID is configured", async () => {
    mocks.run.mockImplementation(async (name, args) => ({
      code: args.join(" ").includes("MICROSOFT_OAUTH_CLIENT_ID") ? 1 : 0,
      stdout: `${answers(args)}\n`,
    }));
    await expect(releaseLocal(root, false)).rejects.toThrow("MICROSOFT_OAUTH_CLIENT_ID");
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it.each([
    ["a modified file", dirty],
    ["another commit", () => (mocks.repository = { sha: "b".repeat(40), dirty: false })],
  ])("does not sign or stage after %s", async (_, change) => {
    mocks.build.mockImplementation(async () => (change(), "reused"));
    await expect(releaseLocal(root, false)).rejects.toThrow("source changed");
    expect(mocks.bridge).not.toHaveBeenCalled();
    expect(mocks.stage).not.toHaveBeenCalled();
  });

  it("does not touch the draft when the source changes or a run starts after staging", async () => {
    mocks.stage.mockImplementationOnce(async () => dirty());
    await expect(releaseLocal(root, false)).rejects.toThrow("source changed");
    mocks.repository = { sha, dirty: false };
    mocks.stage.mockImplementationOnce(async () => {
      mocks.runs.mockRejectedValue(new Error("is active"));
    });
    await expect(releaseLocal(root, false)).rejects.toThrow("is active");
    expect(changes).toEqual([]);
  });
});
