import { findRelease, output, remoteTagCommit, run } from "./common.mjs";

export function selectCommit(tag) {
  if (output("git", ["status", "--porcelain"])) throw new Error("The working tree is not clean.");
  if (output("git", ["branch", "--show-current"]) !== "main")
    throw new Error("Release from the main branch.");
  run("git", ["fetch", "origin", "main", "--tags"]);
  const head = output("git", ["rev-parse", "HEAD"]);
  if (output("git", ["rev-parse", "origin/main"]) !== head)
    throw new Error("Local main must match origin/main.");
  if (findRelease(tag)?.isDraft === false) throw new Error(`${tag} is already published.`);

  const local = output("git", ["tag", "--list", tag])
    ? output("git", ["rev-parse", `${tag}^{commit}`])
    : "";
  const remote = remoteTagCommit(tag);
  if (remote && local !== remote) throw new Error(`Local and remote ${tag} differ.`);
  const commit = local || head;
  if (output("git", ["merge-base", commit, head]) !== commit)
    throw new Error(`${tag} is not part of main.`);
  return { commit, tagged: Boolean(remote) };
}

export function pushTag(tag, commit) {
  if (!output("git", ["tag", "--list", tag]))
    run("git", ["tag", "-a", tag, "-m", `dayctl ${tag}`, commit]);
  run("git", ["push", "origin", `refs/tags/${tag}`]);
}
