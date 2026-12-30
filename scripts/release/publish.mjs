import {
  confirmTag,
  currentRelease,
  output,
  remoteTagCommit,
  reportFailure,
  requireDraft,
  run,
  updaterPublicKey,
} from "./common.mjs";
import { verifyRelease } from "./verify-release.mjs";
import { withTemporaryDirectory } from "./verifyMacOSApp.mjs";

export async function publish() {
  const { tag } = currentRelease();
  run("git", ["fetch", "origin", "--tags"]);
  const commit = remoteTagCommit(tag);
  if (!commit) throw new Error(`${tag} does not exist on GitHub.`);
  requireDraft(tag);
  const release = currentRelease(commit);

  const facts = () => output("gh", ["release", "view", tag, "--json", "body,assets"]);
  const verified = facts();
  if (JSON.parse(verified).body.trim() !== release.notes.trim())
    throw new Error("The draft notes differ from CHANGELOG.md.");
  await withTemporaryDirectory(async (directory) => {
    run("gh", ["release", "download", tag, "--dir", directory]);
    await verifyRelease(directory, { ...release, publicKey: updaterPublicKey(commit) });
  });
  console.log(`Draft ${tag} is verified.`);

  if (!(await confirmTag(`Publish ${tag} to every user?`, tag))) console.log("Not published.");
  else if (facts() !== verified || remoteTagCommit(tag) !== commit)
    throw new Error("The draft changed after verification.");
  else run("gh", ["release", "edit", tag, "--draft=false", "--latest"]);
}

await publish().catch(reportFailure);
