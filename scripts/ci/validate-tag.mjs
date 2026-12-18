import { fileURLToPath } from "node:url";
import { run } from "./process.mjs";
import { runMigrationHistoryCheck } from "./migrations.mjs";

export async function validateReleaseTag(root, tag, sha) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "") || !/^[0-9a-f]{40,64}$/.test(sha ?? ""))
    throw new Error("Release tag or commit SHA is invalid.");
  const validate = await run("node", ["scripts/release/validate-release.mjs", tag], {
    cwd: root,
    inherit: true,
  });
  if (validate.code !== 0) throw new Error("Release metadata validation failed.");
  const tagged = await run("git", ["rev-parse", `${tag}^{commit}`], { cwd: root, inherit: false });
  if (tagged.code !== 0 || tagged.stdout.trim() !== sha)
    throw new Error("Release tag does not resolve to the triggering commit.");
  const ancestor = await run("git", ["merge-base", "--is-ancestor", sha, "origin/main"], {
    cwd: root,
    inherit: false,
  });
  if (ancestor.code !== 0)
    throw new Error("Release commit is not contained in origin/main history.");
  await runMigrationHistoryCheck(root);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await validateReleaseTag(process.cwd(), process.env.RELEASE_TAG, process.env.RELEASE_SHA);
