import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { stdin } from "node:process";
import { inspectEnvironment, preferCargoHomeTools } from "../ci/environment.mjs";
import { git, repositoryState } from "../ci/git.mjs";
import { run } from "../ci/process.mjs";
import { ask, confirm } from "../ci/prompt.mjs";
import {
  githubRepository,
  releaseRuns,
  requireRemoteCi,
  requireUnpublishedRelease,
} from "../ci/release.mjs";
import { validateReleaseTag } from "../ci/validate-tag.mjs";
import { createBridge } from "./bridgeArtifact.mjs";
import { parseChangelog, releaseNotes } from "./changelog.mjs";
import { releaseCredentials } from "./credentials.mjs";
import { githubReleases } from "./githubReleases.mjs";
import { buildResources, buildTarget, compileTarget } from "./localBuild.mjs";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { assertProvenance } from "./provenance.mjs";
import { publishDraft, publishVerifiedDraft, stageRelease } from "./publishDraft.mjs";
import { verifyDraft } from "./verify-release.mjs";
import { updaterPublicKey } from "./verifyMacOSApp.mjs";

const output = async (root, command, args) => {
  const result = await run(command, args, { cwd: root, inherit: false });
  if (result.code !== 0) throw new Error(`${command} ${args.join(" ")} failed.`);
  return result.stdout.trim();
};

export async function releaseContext(root) {
  const { sha, dirty } = await repositoryState(root);
  if (dirty) throw new Error("A release requires a clean working tree.");
  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const tag = `v${version}`;
  const tagged = await git(root, ["rev-parse", "--verify", "--quiet", `${tag}^{commit}`]).catch(
    () => null,
  );
  if (!tagged) throw new Error(`Tag ${tag} does not exist; run ./deploy release tag first.`);
  if (tagged !== sha)
    throw new Error(`Tag ${tag} is another commit; run git switch --detach ${tag} and retry.`);
  await git(root, ["fetch", "origin", "main"]);
  await validateReleaseTag(root, tag, sha);

  const repository = await githubRepository(root);
  const token = await output(root, "gh", ["auth", "token"]).catch(() => {
    throw new Error("GitHub CLI is not signed in; run gh auth login.");
  });
  const client = githubReleases({ repository, token });
  if ((await client.tagCommit(tag)) !== sha)
    throw new Error(`Tag ${tag} on GitHub is another commit; never move a release tag.`);
  await requireRemoteCi(root, sha);
  await requireUnpublishedRelease(root, tag);
  const ciRuns = await releaseRuns(root, tag, sha);
  const changelog = parseChangelog(await readFile(join(root, "CHANGELOG.md"), "utf8"));
  return {
    identity: { origin: "local", repository, sha, tag },
    version,
    notes: releaseNotes(changelog, version),
    client,
    ciRuns,
    publicKey: await updaterPublicKey(join(root, "src-tauri/tauri.macos.conf.json")),
    state: join(root, "src-tauri/target/release-local", tag),
  };
}

async function downloadBuild(root, repository, runId, name, directory) {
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

async function requireSource(root, sha) {
  const current = await repositoryState(root);
  if (current.dirty || current.sha !== sha)
    throw new Error("The source changed during the release; restore the tagged commit and retry.");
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

const expectations = ({ identity, version, notes, publicKey }) => ({
  repository: identity.repository,
  tag: identity.tag,
  version,
  notes,
  publicKey,
});

export async function releaseLocal(root, interactive = stdin.isTTY) {
  if (process.arch !== "arm64") throw new Error("Local releases require Apple Silicon.");
  preferCargoHomeTools();
  const { failures } = await inspectEnvironment({ native: true });
  if (failures.length) throw new Error(`Release toolchain is not ready:\n${failures.join("\n")}`);
  const context = await releaseContext(root);
  const { version, notes, client, ciRuns, publicKey, state } = context;
  const { repository, sha, tag } = context.identity;
  const permission = await output(root, "gh", [
    "api",
    `repos/${repository}`,
    "--jq",
    ".permissions.push",
  ]);
  if (permission !== "true") throw new Error("This GitHub account cannot create releases.");
  const productionClientId = await output(root, "gh", [
    "api",
    `repos/${repository}/actions/variables/GOOGLE_OAUTH_CLIENT_ID`,
    "--jq",
    ".value",
  ]).catch(() => {
    throw new Error("GitHub did not return the GOOGLE_OAUTH_CLIENT_ID variable; cannot build.");
  });
  const { signing, google } = await releaseCredentials({
    publicKey,
    productionClientId,
    prompt: interactive ? { ask, confirm } : null,
  });

  const xcode = (await output(root, "xcodebuild", ["-version"])).replaceAll("\n", " ");
  const rust = await output(root, "rustc", ["--version"]);
  const identity = { ...context.identity, builder: `${rust}; ${xcode}; node ${process.version}` };
  let resources;
  for (const artifact of macOSArtifacts(version)) {
    const result = await buildTarget({
      artifact,
      state,
      version,
      identity,
      ciRuns,
      publicKey,
      google,
      signing,
      download: (runId, name, directory) => downloadBuild(root, repository, runId, name, directory),
      compile: async (target, directory) => {
        resources ??= buildResources(root);
        await resources;
        await compileTarget({ root, artifact: target, version, google, output: directory });
        await requireSource(root, sha);
      },
    });
    console.log(`${artifact.target}: ${result}`);
  }

  const bridge = join(state, "bridge");
  const staged = join(state, "staged");
  for (const directory of [bridge, staged]) await rm(directory, { recursive: true, force: true });
  const inputs = Object.fromEntries(
    macOSArtifacts(version).map((item) => [item.arch, join(state, `release-${item.suffix}`)]),
  );
  await requireSource(root, sha);
  await createBridge({ inputs, output: bridge, version, publicKey, env: signing });
  await stageRelease({
    artifacts: state,
    bridge,
    output: staged,
    version,
    notes,
    identity: { ...identity, ciRuns },
  });
  const releaseId = await publishDraft({
    client,
    output: staged,
    version,
    notes,
    identity,
    beforeChange: async () => {
      await requireSource(root, sha);
      await releaseRuns(root, tag, sha);
    },
  });
  await verifyDraft({ client, releaseId, staged, ...expectations(context) });
  console.log(`Draft ${tag} is uploaded and verified. Next: ./deploy release publish`);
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
