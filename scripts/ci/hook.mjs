import { run } from "./process.mjs";
import { git } from "./git.mjs";
import { findVerification } from "./verification.mjs";

export function parseRefUpdates(input) {
  return input
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [localRef, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
      if (
        !localRef ||
        !localSha ||
        !remoteRef ||
        !remoteSha ||
        !/^[0-9a-f]{40,64}$/.test(localSha) ||
        !/^[0-9a-f]{40,64}$/.test(remoteSha)
      )
        throw new Error(`Invalid pre-push ref update: ${line}`);
      return { localRef, localSha, remoteRef, remoteSha };
    });
}

export async function verifyPushedRefs(root, updates) {
  for (const update of updates) {
    if (/^0+$/.test(update.localSha)) {
      if (/^refs\/tags\/v\d/.test(update.remoteRef))
        throw new Error(`Release tag deletion rejected: ${update.remoteRef}`);
      continue;
    }
    const commit = await git(root, ["rev-parse", `${update.localSha}^{commit}`]);
    if (
      update.remoteRef.startsWith("refs/tags/") &&
      !/^0+$/.test(update.remoteSha) &&
      update.localSha !== update.remoteSha
    )
      throw new Error(`Tag replacement rejected: ${update.remoteRef}`);
    if (!/^0+$/.test(update.remoteSha)) {
      const base = await git(root, ["rev-parse", `${update.remoteSha}^{commit}`]).catch(() => "");
      if (!base)
        throw new Error(`Remote base ${update.remoteSha} unavailable; fetch before pushing.`);
      const fastForward = await run("git", ["merge-base", "--is-ancestor", base, commit], {
        cwd: root,
        inherit: false,
      });
      if (fastForward.code !== 0)
        throw new Error(`Non-fast-forward update rejected: ${update.remoteRef}`);
    }
    const release = /^refs\/tags\/v\d/.test(update.remoteRef);
    const profiles = release ? ["release-equivalent"] : undefined;
    if (!(await findVerification(root, commit, profiles)))
      throw new Error(
        `No current successful preflight record for pushed commit ${commit} (${release ? "release-equivalent" : "checks"} required). Run ./test ${release ? "release" : "ci"}.`,
      );
  }
}
