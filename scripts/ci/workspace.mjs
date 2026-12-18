import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { git } from "./git.mjs";

export async function withWorktree(root, sha, callback) {
  const temp = await mkdtemp(path.join(tmpdir(), "dayctl-preflight-"));
  const worktree = path.join(temp, "checkout");
  let attempted = false;
  let interrupted = null;
  const stop = (signal) => {
    interrupted = signal;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let value;
  try {
    await Promise.all([
      mkdir(path.join(temp, "home"), { recursive: true }),
      mkdir(path.join(temp, "cargo"), { recursive: true }),
    ]);
    attempted = true;
    await git(root, ["worktree", "add", "--detach", worktree, sha], true);
    value = await callback({ temp, worktree });
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    if (attempted)
      await git(root, ["worktree", "remove", "--force", worktree], true).catch(() => undefined);
    await rm(temp, { recursive: true, force: true });
  }
  if (interrupted) {
    process.exitCode = interrupted === "SIGINT" ? 130 : 143;
    throw new Error("Preflight interrupted; temporary worktree cleaned up.");
  }
  return value;
}
