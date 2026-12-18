import { requireRemoteCi, requireUnpublishedRelease } from "./release.mjs";

const [sha, tag] = process.argv.slice(2);
if (!/^[0-9a-f]{40,64}$/.test(sha ?? ""))
  throw new Error("Usage: node scripts/ci/require-ci.mjs <commit-sha> [release-tag]");
await requireRemoteCi(process.cwd(), sha);
if (tag) await requireUnpublishedRelease(process.cwd(), tag);
