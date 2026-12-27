import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { writeProvenance } from "./provenance.mjs";

const sha = "a".repeat(40);
const tag = "v1.2.3";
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

const { releaseContext, releaseLocal, releasePublish } = await import("./localRelease.mjs");
const { main } = await import("../ci/cli.mjs");
const answers = (args) => {
  const text = args.join(" ");
  if (text.includes("permissions")) return "true";
  return text.includes("GOOGLE_OAUTH_CLIENT_ID") ? "production-id" : "token";
};
const draft = { id: 5, draft: true, prerelease: false, tag_name: tag, body: "n", assets: [] };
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
  mocks.credentials.mockReset().mockResolvedValue({ signing: {}, google: {} });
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
