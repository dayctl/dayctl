import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

export const LICENSE_RESOURCE_FILES = [
  "LICENSE",
  "MPL-SOURCES.md",
  "THIRD_PARTY_NOTICES.md",
  "node.txt",
  "rust.html",
].sort();

export async function validateResourceDirectory(directory) {
  const files = (await readdir(directory)).sort();
  if (JSON.stringify(files) !== JSON.stringify(LICENSE_RESOURCE_FILES)) {
    throw new Error("Incomplete or unexpected generated license resource set.");
  }

  const contents = new Map();
  for (const filename of files) {
    const metadata = await lstat(join(directory, filename));
    if (!metadata.isFile() || metadata.size === 0 || metadata.size > 50 * 1024 * 1024) {
      throw new Error(`Invalid generated license resource: ${filename}`);
    }
    contents.set(filename, await readFile(join(directory, filename), "utf8"));
  }

  const node = contents.get("node.txt");
  const rust = contents.get("rust.html");
  if (
    !contents.get("LICENSE").startsWith("MIT License") ||
    !/^dayctl - Third-party JavaScript licenses\n[\s\S]*Package versions: [1-9]\d*/.test(node) ||
    !/<html[\s>]/i.test(rust) ||
    !/<\/html>/i.test(rust) ||
    /<script\b/i.test(rust)
  ) {
    throw new Error("Malformed generated license resource content.");
  }

  for (const filename of ["MPL-SOURCES.md", "THIRD_PARTY_NOTICES.md"]) {
    if (!contents.get(filename).trim())
      throw new Error(`Empty generated license resource: ${filename}`);
  }

  return new Map(
    files.map((filename) => [
      filename,
      createHash("sha256").update(contents.get(filename)).digest("hex"),
    ]),
  );
}

export async function publishLicenseResources(stagingDirectory, outputDirectory) {
  await validateResourceDirectory(stagingDirectory);
  const parentDirectory = dirname(outputDirectory);
  const backupDirectory = join(parentDirectory, `.licenses-backup-${randomUUID()}`);
  let movedExisting = false;

  try {
    try {
      await rename(outputDirectory, backupDirectory);
      movedExisting = true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    await rename(stagingDirectory, outputDirectory);
    if (movedExisting) await rm(backupDirectory, { recursive: true, force: true });
  } catch (error) {
    if (movedExisting) {
      try {
        await rename(backupDirectory, outputDirectory);
      } catch {
        throw new Error("Failed to restore previous license resources after publishing failed.");
      }
    }
    throw error;
  }
}
