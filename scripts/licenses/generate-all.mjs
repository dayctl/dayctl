import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectFrontendBundle } from "./bundle.mjs";
import { writeNodeNotices } from "./generate.mjs";
import { readLicenses } from "./report.mjs";
import { publishLicenseResources } from "./resources.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const tauriDirectory = join(root, "src-tauri");
const resourcesDirectory = join(tauriDirectory, "resources");
const outputDirectory = join(resourcesDirectory, "licenses");
const toolVersions = { cargoAbout: "0.9.3", cargoDeny: "0.20.2" };
process.env.PATH = `${join(homedir(), ".cargo/bin")}${delimiter}${process.env.PATH}`;

function versionOf(command, args) {
  return execFileSync(command, args, { encoding: "utf8" }).trim();
}

function assertToolVersion(command, args, expected, label) {
  const actual = versionOf(command, args);
  if (actual.split(/\s+/).at(-1) !== expected)
    throw new Error(`Expected ${label} ${expected}; found ${actual}.`);
}

async function lockDigests() {
  const paths = [join(root, "pnpm-lock.yaml"), join(tauriDirectory, "Cargo.lock")];
  const pairs = await Promise.all(
    paths.map(async (path) => [
      path,
      createHash("sha256")
        .update(await readFile(path))
        .digest("hex"),
    ]),
  );
  return new Map(pairs);
}

async function ensureLocksUnchanged(before) {
  const after = await lockDigests();
  for (const [path, digest] of before) {
    if (after.get(path) !== digest) throw new Error(`Dependency lockfile changed: ${path}`);
  }
}

async function writeRustNotices(destination) {
  assertToolVersion("cargo", ["about", "--version"], toolVersions.cargoAbout, "cargo-about");
  const output = execFileSync(
    "cargo",
    [
      "about",
      "generate",
      "--frozen",
      "--fail",
      "--manifest-path",
      "Cargo.toml",
      "--output-file",
      destination,
      "about.hbs",
    ],
    {
      cwd: tauriDirectory,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, CARGO_NET_OFFLINE: "true" },
    },
  );
  if (output.trim()) throw new Error("cargo-about unexpectedly wrote report data to stdout.");
}

export async function generateAllResources() {
  const locks = await lockDigests();
  await mkdir(resourcesDirectory, { recursive: true });
  const stagingDirectory = await mkdtemp(join(resourcesDirectory, ".licenses-stage-"));

  try {
    console.log("Checking dependency licenses...");
    assertToolVersion("cargo", ["deny", "--version"], toolVersions.cargoDeny, "cargo-deny");
    execFileSync("pnpm", ["licenses:check"], { cwd: root, stdio: "inherit" });

    console.log("Inspecting production frontend bundle...");
    const report = readLicenses(false);
    const bundlePackages = new Set(await inspectFrontendBundle(root, report));
    const nodeCount = await writeNodeNotices(
      join(stagingDirectory, "node.txt"),
      bundlePackages,
      report,
    );

    console.log("Generating locked Apple-target Rust notices...");
    await writeRustNotices(join(stagingDirectory, "rust.html"));

    await Promise.all([
      copyFile(join(root, "LICENSE"), join(stagingDirectory, "LICENSE")),
      copyFile(
        join(root, "THIRD_PARTY_NOTICES.md"),
        join(stagingDirectory, "THIRD_PARTY_NOTICES.md"),
      ),
      copyFile(join(root, "MPL-SOURCES.md"), join(stagingDirectory, "MPL-SOURCES.md")),
    ]);

    await ensureLocksUnchanged(locks);
    await publishLicenseResources(stagingDirectory, outputDirectory);
    console.log(`License resources generated: ${nodeCount} bundled JavaScript package versions.`);
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true });
  }
}

try {
  await generateAllResources();
} catch (error) {
  console.error("License generation failed:", error.message);
  process.exitCode = 1;
}
