import { git } from "./git.mjs";
import { run } from "./process.mjs";
import { buildPlan } from "./changePlan.mjs";

export function parseNameStatusZ(output) {
  const tokens = output.split("\0").filter((token) => token !== "");
  const paths = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const status = tokens[index];
    if (/^[RC]/.test(status)) {
      paths.push(tokens[index + 1], tokens[index + 2]);
      index += 2;
    } else {
      paths.push(tokens[index + 1]);
      index += 1;
    }
  }
  return paths;
}

async function diffPaths(root, range) {
  const result = await run("git", ["diff", "--name-status", "-z", ...range], {
    cwd: root,
    inherit: false,
  });
  if (result.code !== 0) throw new Error(result.stderr.trim() || "git diff failed.");
  return parseNameStatusZ(result.stdout);
}

const ZERO_SHA = /^0+$/;

async function isAncestor(root, ancestor, descendant) {
  const result = await run("git", ["merge-base", "--is-ancestor", ancestor, descendant], {
    cwd: root,
    inherit: false,
  });
  return result.code === 0;
}

export async function resolveChangedPaths(root, { eventName, baseSha, headSha, forceFullReason }) {
  try {
    if (forceFullReason) return { fullOverride: forceFullReason };
    if (eventName === "pull_request") {
      if (!baseSha || !headSha)
        return { fullOverride: "pull_request event missing base or head SHA" };
      return { paths: await diffPaths(root, [`${baseSha}...${headSha}`]) };
    }
    if (eventName === "push") {
      if (!baseSha || ZERO_SHA.test(baseSha))
        return { fullOverride: "push has no previous commit (new branch or force-push history)" };
      if (!(await isAncestor(root, baseSha, headSha ?? "HEAD")))
        return { fullOverride: "push base is not an ancestor of head (non-fast-forward)" };
      return { paths: await diffPaths(root, [`${baseSha}..${headSha ?? "HEAD"}`]) };
    }
    if (eventName === "workflow_dispatch")
      return { fullOverride: "workflow_dispatch always runs full validation" };
    if (eventName && eventName !== "local")
      return { fullOverride: `unrecognized trigger "${eventName}"` };

    const base =
      baseSha ??
      (await git(root, ["merge-base", "origin/main", "HEAD"], false).catch(() =>
        git(root, ["rev-parse", "HEAD~1"], false).catch(() => null),
      ));
    if (!base) return { fullOverride: "no usable comparison base was found locally" };
    return { paths: await diffPaths(root, headSha ? [`${base}..${headSha}`] : [base]) };
  } catch (error) {
    return { fullOverride: `changed-file detection failed: ${error.message}` };
  }
}

export async function resolvePlan(root, trigger) {
  const { paths, fullOverride } = await resolveChangedPaths(root, trigger);
  return buildPlan(paths ?? [], { fullOverride });
}
