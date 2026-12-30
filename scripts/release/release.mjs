import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { runMigrationHistoryCheck } from "../ci/migrations.mjs";
import { checkSource, packageApp } from "./buildAssets.mjs";
import { checksumsOf, recordBuild, recordedBuild } from "./checksums.mjs";
import { confirmTag, currentRelease, reportFailure, requireSuccessfulCi, run } from "./common.mjs";
import { uploadBuild } from "./draftAssets.mjs";
import { releaseEnvironment } from "./environment.mjs";
import { pushTag, selectCommit } from "./releaseTag.mjs";
import { signDraft } from "./signingRun.mjs";

const source = join(homedir(), "Library/Caches/dayctl-release");
const target = resolve("src-tauri/target");
const assets = join(target, "release-assets");

async function build({ release, commit, directory, environment }) {
  const { tag, version } = release;
  checkSource({ source, commit, clean: environment.clean });
  run(process.execPath, ["scripts/release/validate-release.mjs", tag], { cwd: source });
  await runMigrationHistoryCheck(source, { release: tag });
  await packageApp({ source, target, directory, version, ...environment });
  run("git", ["worktree", "remove", "--force", source]);
  return checksumsOf(directory, version);
}

async function release(rebuild) {
  const { tag } = currentRelease();
  const { commit, tagged } = selectCommit(tag);
  const selected = currentRelease(commit);
  if (selected.tag !== tag) throw new Error(`${tag} does not contain version ${tag.slice(1)}.`);
  requireSuccessfulCi(commit);
  const environment = releaseEnvironment();
  environment.clean.CARGO_TARGET_DIR = target;

  const origin = tagged ? "existing tag" : "new tag";
  if (!(await confirmTag(`Release ${commit.slice(0, 7)} as ${tag} (${origin})?`, tag))) {
    console.log("Not released.");
    return;
  }

  const directory = join(assets, tag);
  const record = join(assets, `${tag}.json`);
  if (rebuild) rmSync(record, { force: true });
  let checksums = recordedBuild(record, { commit, directory, version: selected.version });
  if (checksums) console.log(`Using the verified build of ${commit.slice(0, 7)}.`);
  else {
    mkdirSync(assets, { recursive: true });
    rmSync(record, { force: true });
    checksums = await build({ release: selected, commit, directory, environment });
    recordBuild(record, { commit, checksums });
  }

  if (!tagged) pushTag(tag, commit);
  const notesFile = join(assets, `${tag}.md`);
  writeFileSync(notesFile, selected.notes);
  uploadBuild({ ...selected, directory, checksums, notesFile });
  signDraft(tag, checksums);
  console.log(`Draft ${tag} is signed. Test it, then: pnpm release:publish`);
}

await release(process.argv.includes("--rebuild")).catch(reportFailure);
