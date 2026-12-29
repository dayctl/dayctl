import { runMigrationHistoryCheck } from "../ci/migrations.mjs";
import { confirmTag, currentRelease, output, requireSuccessfulCi, run } from "./common.mjs";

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
if (output("git", ["tag", "--list", tag])) throw new Error(`${tag} already exists.`);

run(process.execPath, ["scripts/release/validate-release.mjs", tag]);
await runMigrationHistoryCheck(process.cwd(), { release: tag });
requireSuccessfulCi(sha);
run("pnpm", ["install", "--frozen-lockfile"]);
run("pnpm", ["check:rust"]);
run("pnpm", ["check:webkit"]);

if (await confirmTag(`Tag ${sha.slice(0, 7)} as ${tag} and build its draft?`, tag)) {
  if (output("git", ["rev-parse", "HEAD"]) !== sha || output("git", ["status", "--porcelain"]))
    throw new Error("The checkout changed during the checks.");
  run("git", ["tag", "-a", tag, "-m", `dayctl ${tag}`, sha]);
  run("git", ["push", "origin", `refs/tags/${tag}`]);
  run("pnpm", ["release:draft"]);
  console.log(`Tagged ${tag}. When the Release workflow is done: pnpm release:publish`);
} else {
  console.log("Not tagged.");
}
