import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseChangelog, releaseNotes } from "./changelog.mjs";

export const output = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();

export const run = (command, args, env = process.env) =>
  execFileSync(command, args, { stdio: "inherit", env });

export function currentRelease() {
  const { version, repository } = JSON.parse(readFileSync("package.json", "utf8"));
  const tag = `v${version}`;
  const name = /github\.com\/([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(repository.url)[1];
  const notes = releaseNotes(parseChangelog(readFileSync("CHANGELOG.md", "utf8")), version);
  return { version, tag, repository: name, notes };
}

export function requireTaggedCheckout(tag) {
  if (output("git", ["status", "--porcelain"])) throw new Error("The working tree is not clean.");
  const head = output("git", ["rev-parse", "HEAD"]);
  const remote = output("git", ["ls-remote", "origin", `refs/tags/${tag}^{}`]).split("\t")[0];
  if (remote !== head) throw new Error(`Check out the commit of ${tag} on GitHub first.`);
}

export function findRelease(tag) {
  const listed = JSON.parse(
    output("gh", ["release", "list", "--limit", "100", "--json", "tagName,isDraft"]),
  );
  return listed.find((release) => release.tagName === tag);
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
