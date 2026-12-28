import { rm } from "node:fs/promises";
import { join } from "node:path";
import { stdin } from "node:process";
import { inspectEnvironment, preferCargoHomeTools } from "../ci/environment.mjs";
import { repositoryState } from "../ci/git.mjs";
import { ask, confirm } from "../ci/prompt.mjs";
import { releaseRuns } from "../ci/release.mjs";
import { createBridge } from "./bridgeArtifact.mjs";
import { releaseCredentials } from "./credentials.mjs";
import { buildResources, buildTarget, compileTarget } from "./localBuild.mjs";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { publishDraft, stageRelease } from "./publishDraft.mjs";
import { verifyDraft } from "./verify-release.mjs";
import { downloadBuild } from "./localPublish.mjs";
import { expectations, output, releaseContext } from "./releaseContext.mjs";

async function requireSource(root, sha) {
  const current = await repositoryState(root);
  if (current.dirty || current.sha !== sha)
    throw new Error("The source changed during the release; restore the tagged commit and retry.");
}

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
  const microsoftClientId = await output(root, "gh", [
    "api",
    `repos/${repository}/actions/variables?per_page=100`,
    "--paginate",
    "--jq",
    '.variables[] | select(.name == "MICROSOFT_OAUTH_CLIENT_ID") | .value',
  ]);
  if (!microsoftClientId)
    console.log(
      "MICROSOFT_OAUTH_CLIENT_ID is not set on GitHub; this build does not offer Outlook.",
    );
  const { signing, google, microsoft } = await releaseCredentials({
    publicKey,
    productionClientId,
    microsoftClientId,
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
      microsoft,
      signing,
      download: (runId, name, directory) => downloadBuild(root, repository, runId, name, directory),
      compile: async (target, directory) => {
        resources ??= buildResources(root);
        await resources;
        await compileTarget({
          root,
          artifact: target,
          version,
          google,
          microsoft,
          output: directory,
        });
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
