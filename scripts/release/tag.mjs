import { runMigrationHistoryCheck } from "../ci/migrations.mjs";
import { currentRelease, output, run } from "./common.mjs";

const { tag } = currentRelease();
if (
  output("git", ["status", "--porcelain"]) ||
  output("git", ["branch", "--show-current"]) !== "main"
)
  throw new Error("Tag from a clean main checkout.");
run("git", ["fetch", "origin", "main", "--tags"]);
const sha = output("git", ["rev-parse", "HEAD"]);
if (output("git", ["rev-parse", "origin/main"]) !== sha)
  throw new Error("Local main must match origin/main.");

run(process.execPath, ["scripts/release/validate-release.mjs", tag]);
await runMigrationHistoryCheck(process.cwd(), { release: tag });

const ci = output("gh", [
  ...["run", "list", "--workflow=ci.yml", "--branch=main", "--event=push", `--commit=${sha}`],
  ...["--limit=1", "--json=conclusion", "--jq=.[0].conclusion"],
]);
if (ci !== "success") throw new Error(`CI has not succeeded for ${sha}.`);

run("git", ["tag", "-a", tag, "-m", `dayctl ${tag}`]);
run("git", ["push", "origin", `refs/tags/${tag}`]);
console.log(`Tagged ${tag}. Next: pnpm release:draft`);
