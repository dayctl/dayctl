import { execFileSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { macOSArtifacts, updaterBridge } from "./macosArtifacts.mjs";
import { extractArchive, withTemporaryDirectory } from "./verifyMacOSApp.mjs";

const run = (command, args) =>
  execFileSync(command, args, { stdio: ["ignore", "ignore", "inherit"] });

export function archiveApp(directory, archive) {
  const anonymous = ["--uid", "0", "--gid", "0", "--uname", "", "--gname", ""];
  const metadata = ["--no-xattrs", "--no-mac-metadata", ...anonymous];
  run("/usr/bin/tar", [...metadata, "-czf", archive, "-C", directory, "dayctl.app"]);
}

export async function createBridge(directory, version) {
  await withTemporaryDirectory(async (temporary) => {
    const apps = [];
    for (const artifact of macOSArtifacts(version)) {
      const extracted = join(temporary, artifact.suffix);
      await mkdir(extracted);
      apps.push(await extractArchive(join(directory, artifact.archive), extracted));
    }
    const [first, second] = apps;
    const plist = (app) => readFile(join(app, "Contents/Info.plist"), "utf8");
    if ((await plist(first)) !== (await plist(second)))
      throw new Error("Architecture bundles declare different application metadata.");
    const [target, other] = apps.map((app) => join(app, "Contents/MacOS/dayctl"));
    run("lipo", ["-create", target, other, "-output", target]);
    run("codesign", ["--force", "--sign", "-", "--options", "runtime", first]);
    archiveApp(join(first, ".."), join(directory, updaterBridge(version).archive));
  });
}
