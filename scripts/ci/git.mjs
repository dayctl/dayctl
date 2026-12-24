import { run } from "./process.mjs";

export async function git(root, args, inherit = false) {
  const result = await run("git", args, { cwd: root, inherit });
  if (result.code !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed.`);
  return result.stdout.trim();
}

export async function repositoryState(root) {
  const [sha, branch, dirty] = await Promise.all([
    git(root, ["rev-parse", "HEAD"]),
    git(root, ["branch", "--show-current"]),
    git(root, ["status", "--porcelain", "--untracked-files=all"]),
  ]);
  return { sha, branch: branch || "(detached)", dirty: Boolean(dirty) };
}
