import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { git, repositoryState } from "../ci/git.mjs";
import { run } from "../ci/process.mjs";
import {
  githubRepository,
  releaseRuns,
  requireRemoteCi,
  requireUnpublishedRelease,
} from "../ci/release.mjs";
import { validateReleaseTag } from "../ci/validate-tag.mjs";
import { parseChangelog, releaseNotes } from "./changelog.mjs";
import { githubReleases } from "./githubReleases.mjs";
import { updaterPublicKey } from "./verifyMacOSApp.mjs";

export const output = async (root, command, args) => {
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

export const expectations = ({ identity, version, notes, publicKey }) => ({
  repository: identity.repository,
  tag: identity.tag,
  version,
  notes,
  publicKey,
});
