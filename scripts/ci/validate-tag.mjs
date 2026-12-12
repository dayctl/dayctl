import { run } from "./process.mjs";
import { runMigrationHistoryCheck } from "./migrations.mjs";

const { RELEASE_TAG: tag, RELEASE_SHA: sha } = process.env;
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "") || !/^[0-9a-f]{40,64}$/.test(sha ?? ""))
  throw new Error("Release tag or commit SHA is invalid.");
const validate = await run("node", ["scripts/release/validate-release.mjs", tag], {
  inherit: true,
});
if (validate.code !== 0) process.exit(validate.code);
const tagged = await run("git", ["rev-parse", `${tag}^{commit}`], { inherit: false });
if (tagged.code !== 0 || tagged.stdout.trim() !== sha)
  throw new Error("Release tag does not resolve to the triggering commit.");
const ancestor = await run("git", ["merge-base", "--is-ancestor", sha, "origin/main"], {
  inherit: false,
});
if (ancestor.code !== 0) throw new Error("Release commit is not contained in origin/main history.");
await runMigrationHistoryCheck(process.cwd());
