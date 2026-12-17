import { createHash } from "node:crypto";
import { open, readFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git } from "./git.mjs";

export async function withOperationLock(root, action) {
  const commonDirectory = await git(root, ["rev-parse", "--git-common-dir"]);
  const lockIdentity = path.resolve(root, commonDirectory);
  const lock = path.join(
    os.tmpdir(),
    `yellowey-deploy-${createHash("sha256").update(lockIdentity).digest("hex")}.lock`,
  );
  const release = await tryLock(lock);
  if (!release) throw new Error("Another Yellowey deploy operation is active.");
  try {
    return await action();
  } finally {
    await release();
  }
}

export async function tryLock(lock) {
  let handle;
  try {
    handle = await open(lock, "wx", 0o600);
    await handle.writeFile(`${process.pid}\n`);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(await readFile(lock, "utf8").catch(() => "0"));
    try {
      process.kill(pid, 0);
      return null;
    } catch (probe) {
      if (probe.code !== "ESRCH") throw probe;
      await unlink(lock).catch(() => undefined);
      return tryLock(lock);
    }
  }
  return async () => {
    await handle.close();
    await unlink(lock).catch(() => undefined);
  };
}
