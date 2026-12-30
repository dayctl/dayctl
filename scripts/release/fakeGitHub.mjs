import { createHash } from "node:crypto";
import { copyFileSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const digest = (file) => `sha256:${createHash("sha256").update(readFileSync(file)).digest("hex")}`;

// Answers the gh and git calls of the release scripts for v1.2.3 from memory.
export function fakeGitHub(files = {}) {
  const github = {
    assets: new Map(),
    calls: [],
    commit: "a".repeat(40),
    conclusion: "success",
    draft: undefined,
    files,
    tagCommit: "a".repeat(40),
    uploadsBeforeFailure: Infinity,
    runUrl: "https://github.com/dayctl/dayctl/actions/runs/42",
    signingFails: false,
  };

  function upload(paths) {
    for (const file of paths) {
      const interrupted = github.uploadsBeforeFailure-- <= 0;
      const asset = interrupted
        ? { state: "starter", digest: null }
        : { state: "uploaded", digest: digest(file) };
      github.assets.set(basename(file), { ...asset, file });
      if (interrupted) throw new Error("connection lost");
    }
  }

  function download(args) {
    const directory = args[args.indexOf("--dir") + 1];
    for (const name of args.filter((_, index) => args[index - 1] === "--pattern")) {
      const asset = github.assets.get(name);
      if (asset) copyFileSync(asset.file, join(directory, name));
    }
  }

  const release = {
    list: () =>
      JSON.stringify(
        github.draft === undefined ? [] : [{ tagName: "v1.2.3", isDraft: github.draft }],
      ),
    view: () =>
      JSON.stringify({
        assets: [...github.assets].map(([name, { state, digest }]) => ({ name, state, digest })),
      }),
    create: () => void (github.draft = true),
    edit: () => "",
    "delete-asset": (args) => void github.assets.delete(args[3]),
    upload: (args) => upload(args.filter((value) => value.startsWith("/"))),
    download,
  };

  const git = {
    "rev-parse": () => github.commit,
    "ls-remote": () => `${github.tagCommit}\trefs/tags/v1.2.3^{}`,
    show: ([, object]) => github.files[object.split(":")[1]],
    "merge-base": () => "",
  };

  github.execute = (command, args) => {
    github.calls.push([command, ...args].join(" "));
    if (command === "git" && git[args[0]]) return git[args[0]](args) ?? "";
    if (command === "gh" && args[0] === "release") return release[args[1]](args) ?? "";
    if (command === "gh" && args[0] === "workflow") return github.runUrl;
    if (command === "gh" && args[0] === "run" && args[1] === "list") return github.conclusion;
    if (command === "gh" && args[1] === "watch") {
      if (github.signingFails) throw new Error("exit 1");
      return "";
    }
    throw new Error(`Unexpected call: ${command} ${args.join(" ")}`);
  };
  github.called = (text) => github.calls.filter((call) => call.includes(text));
  return github;
}
