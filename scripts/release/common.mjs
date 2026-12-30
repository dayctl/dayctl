import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseChangelog, releaseNotes } from "./changelog.mjs";

export const output = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

export const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });

export const readAt = (commit, file) =>
  commit ? output("git", ["show", `${commit}:${file}`]) : readFileSync(file, "utf8");

export function currentRelease(commit) {
  const { version, repository } = JSON.parse(readAt(commit, "package.json"));
  const tag = `v${version}`;
  const name = /github\.com\/([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(repository.url)[1];
  const notes = releaseNotes(parseChangelog(readAt(commit, "CHANGELOG.md")), version);
  return { version, tag, repository: name, notes };
}

export const updaterPublicKey = (commit) =>
  JSON.parse(readAt(commit, "src-tauri/tauri.macos.conf.json")).plugins.updater.pubkey;

export function remoteTagCommit(tag) {
  const refs = output("git", ["ls-remote", "origin", `refs/tags/${tag}`, `refs/tags/${tag}^{}`]);
  return refs.split("\n").at(-1).split("\t")[0];
}

export function findRelease(tag) {
  const listed = JSON.parse(
    output("gh", ["release", "list", "--limit", "100", "--json", "tagName,isDraft"]),
  );
  return listed.find((release) => release.tagName === tag);
}

export function requireDraft(tag) {
  const release = findRelease(tag);
  if (!release) throw new Error(`No draft exists for ${tag}.`);
  if (!release.isDraft) throw new Error(`${tag} is already published.`);
}

export function requireSuccessfulCi(sha) {
  const conclusion = output("gh", [
    ...["run", "list", "--workflow=ci.yml", "--branch=main", "--event=push", `--commit=${sha}`],
    ...["--limit=1", "--json=conclusion", "--jq=.[0].conclusion"],
  ]);
  if (conclusion !== "success") throw new Error(`CI has not succeeded for ${sha}.`);
}

export async function confirmTag(question, tag) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question} Type ${tag} to confirm: `);
  prompt.close();
  return answer.trim() === tag;
}

export function reportFailure(error) {
  console.error(`\n${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
