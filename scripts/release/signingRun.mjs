import { output, run } from "./common.mjs";

export function signDraft(tag, checksums) {
  const started = output("gh", [
    ...["workflow", "run", "release.yml", "--ref", "main"],
    ...["--raw-field", `tag=${tag}`, "--raw-field", `checksums=${checksums}`],
  ]);
  const id = /\/actions\/runs\/(\d+)/.exec(started)?.[1];
  if (!id)
    throw new Error("Signing was started, but GitHub did not name the run. Open the Actions tab.");
  console.log(started);
  try {
    run("gh", ["run", "watch", id, "--exit-status", "--interval", "10"]);
  } catch {
    throw new Error(
      `Signing ${tag} did not succeed. See gh run view ${id} --log-failed, then run pnpm release again; it keeps the build.`,
    );
  }
}
