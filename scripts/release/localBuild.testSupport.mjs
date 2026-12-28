import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { macOSArtifacts } from "./macosArtifacts.mjs";
import { tarGz } from "./releaseFixtures.mjs";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";

export const version = "1.2.3";
export const [arm, intel] = macOSArtifacts(version);
export const google = { id: "client-id", secret: "client-secret" };
export const microsoft = "microsoft-id";

export const identity = {
  origin: "local",
  repository: "dayctl/dayctl",
  sha: "a".repeat(40),
  tag: "v1.2.3",
  builder: "toolchain",
};

export const archive = (binary) => tarGz([["dayctl.app/Contents/MacOS/dayctl", binary]]);
export const writeBuild = async (artifact, directory, client = google) => {
  await writeFile(join(directory, artifact.dmg), `dmg ${artifact.arch}`);
  await writeFile(
    join(directory, artifact.archive),
    archive(`${client.id} ${client.secret} ${client.microsoft ?? microsoft}`),
  );
};

export const verifyPackages = (publicKey) => async (directory, artifact) =>
  verifyUpdaterSignature({
    archive: await readFile(join(directory, artifact.archive)),
    signature: await readFile(join(directory, artifact.signature), "utf8"),
    publicKey,
  });
