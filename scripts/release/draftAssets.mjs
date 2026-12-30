import { join } from "node:path";
import { parseChecksums } from "./checksums.mjs";
import { findRelease, output, requireDraft, run } from "./common.mjs";

const remoteAssets = (tag) =>
  JSON.parse(output("gh", ["release", "view", tag, "--json", "assets"])).assets;

const matches = (asset, expected) =>
  asset.state === "uploaded" && asset.digest === `sha256:${expected.get(asset.name)}`;

export function uploadBuild({ tag, version, directory, checksums, notesFile }) {
  const expected = parseChecksums(checksums, version);
  if (findRelease(tag)) {
    requireDraft(tag);
    run("gh", ["release", "edit", tag, "--notes-file", notesFile]);
  } else {
    const options = ["--draft", "--verify-tag", "--title", `dayctl ${tag}`];
    run("gh", ["release", "create", tag, ...options, "--notes-file", notesFile]);
  }

  const present = new Set();
  for (const asset of remoteAssets(tag))
    if (matches(asset, expected)) present.add(asset.name);
    else run("gh", ["release", "delete-asset", tag, asset.name, "--yes"]);

  const missing = [...expected.keys()].filter((name) => !present.has(name));
  if (missing.length)
    run("gh", ["release", "upload", tag, ...missing.map((name) => join(directory, name))]);

  const uploaded = remoteAssets(tag).filter((asset) => matches(asset, expected));
  if (uploaded.length !== expected.size)
    throw new Error(`The upload to ${tag} is incomplete. Run pnpm release again.`);
}
