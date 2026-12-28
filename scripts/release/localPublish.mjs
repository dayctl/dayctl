import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { stdin } from "node:process";
import { run } from "../ci/process.mjs";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { assertProvenance } from "./provenance.mjs";
import { ask } from "../ci/prompt.mjs";
import { releaseRuns } from "../ci/release.mjs";
import { expectations, releaseContext } from "./releaseContext.mjs";
import { publishVerifiedDraft } from "./publishDraft.mjs";
import { verifyDraft } from "./verify-release.mjs";

export async function downloadBuild(root, repository, runId, name, directory) {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const result = await run(
    "gh",
    ["run", "download", runId, "--repo", repository, "--name", name, "--dir", directory],
    { cwd: root, inherit: false },
  );
  if (result.code !== 0) await rm(directory, { recursive: true, force: true });
  return result.code === 0;
}

async function githubBuildFiles(root, { identity, version, ciRuns, state }) {
  const [latest] = ciRuns;
  if (latest?.conclusion !== "success")
    throw new Error(
      `The draft has no local build and its latest GitHub run did not succeed; rebuild ${identity.tag}.`,
    );
  const paths = {};
  for (const artifact of macOSArtifacts(version)) {
    const name = `release-${artifact.suffix}`;
    const directory = join(state, `github-${artifact.suffix}`);
    if (!(await downloadBuild(root, identity.repository, latest.runId, name, directory)))
      throw new Error(`GitHub run ${latest.runId} no longer has ${name}; build the draft again.`);
    const files = [artifact.dmg, artifact.archive, artifact.signature];
    await assertProvenance(directory, {
      identity: { ...identity, ciRuns: [latest] },
      target: artifact,
      files,
    });
    for (const file of files) paths[file] = join(directory, file);
  }
  return paths;
}

export async function releasePublish(root, interactive = stdin.isTTY) {
  if (!interactive) throw new Error("Publishing requires an interactive terminal.");
  const context = await releaseContext(root);
  const { client, state } = context;
  const { sha, tag } = context.identity;
  const draft = await client.findByTag(tag);
  if (!draft) throw new Error(`No draft exists for ${tag}; run ./deploy release local.`);
  const staged = existsSync(join(state, "staged")) ? join(state, "staged") : undefined;
  const githubFiles = staged ? undefined : await githubBuildFiles(root, context);
  const verified = await verifyDraft({
    client,
    releaseId: draft.id,
    staged,
    githubFiles,
    ...expectations(context),
  });
  const answer = await ask(
    `Publish dayctl ${tag} to every user? This cannot be undone. Type ${tag} to confirm: `,
  );
  if (answer.trim() !== tag) return console.log("Not published.");
  const published = await publishVerifiedDraft({
    client,
    verified,
    tag,
    sha,
    beforeChange: () => releaseRuns(root, tag, sha),
  });
  console.log(`Published ${published.html_url}`);
}
