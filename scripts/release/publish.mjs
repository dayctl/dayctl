import { confirmTag, currentRelease, findRelease, output, run } from "./common.mjs";
import { verifyRelease } from "./verify-release.mjs";
import { updaterPublicKey, withTemporaryDirectory } from "./verifyMacOSApp.mjs";

const release = currentRelease();
const { tag } = release;
if (!findRelease(tag)?.isDraft) throw new Error(`No draft exists for ${tag}.`);

const facts = () => output("gh", ["release", "view", tag, "--json", "body,assets"]);
const verified = facts();
if (JSON.parse(verified).body.trim() !== release.notes.trim())
  throw new Error("The draft notes differ from CHANGELOG.md.");
const publicKey = await updaterPublicKey();
await withTemporaryDirectory(async (directory) => {
  run("gh", ["release", "download", tag, "--dir", directory]);
  await verifyRelease(directory, { ...release, publicKey });
});
console.log(`Draft ${tag} is verified.`);

if (!(await confirmTag(`Publish ${tag} to every user?`, tag))) console.log("Not published.");
else if (facts() !== verified) throw new Error("The draft changed after verification.");
else run("gh", ["release", "edit", tag, "--draft=false", "--latest"]);
