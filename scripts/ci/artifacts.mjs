import { access, readdir } from "node:fs/promises";
import path from "node:path";
import { macOSArtifacts } from "../release/macosArtifacts.mjs";
import { run } from "./process.mjs";

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export function assertMacOSArchitectures(output, expected = ["arm64", "x86_64"]) {
  const actual = output.trim().split(/\s+/).filter(Boolean).sort();
  const required = [...expected].sort();

  if (actual.length !== required.length || actual.some((cpu, index) => cpu !== required[index])) {
    throw new Error(
      `Application architecture mismatch. Expected ${required.join(", ")}; received ${actual.join(", ") || "none"}.`,
    );
  }

  return actual.join(" ");
}

export async function verifyBundle(
  app,
  expectedVersion,
  expectedArchitectures = ["arm64", "x86_64"],
) {
  const binary = path.join(app, "Contents/MacOS/dayctl");
  const plistPath = path.join(app, "Contents/Info.plist");
  const [architectures, identifier, version, executableName, licenseDir, signature] =
    await Promise.all([
      run("lipo", ["-archs", binary], { inherit: false }),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleIdentifier", plistPath], {
        inherit: false,
      }),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleShortVersionString", plistPath], {
        inherit: false,
      }),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleExecutable", plistPath], {
        inherit: false,
      }),
      readdir(path.join(app, "Contents/Resources/licenses")).catch(() => []),
      run("codesign", ["--verify", "--deep", "--strict", app], { inherit: false }),
    ]);
  if (architectures.code !== 0) {
    throw new Error(`Application architecture inspection failed: ${architectures.stderr.trim()}`);
  }

  const verifiedArchitectures = assertMacOSArchitectures(
    architectures.stdout,
    expectedArchitectures,
  );
  if (
    identifier.stdout.trim() !== "app.dayctl.calendar" ||
    version.stdout.trim() !== expectedVersion
  )
    throw new Error("Application identifier or version metadata mismatch.");
  if (executableName.stdout.trim() !== "dayctl")
    throw new Error("Application executable metadata mismatch.");
  if (
    !["node.txt", "rust.html", "LICENSE", "THIRD_PARTY_NOTICES.md", "MPL-SOURCES.md"].every(
      (name) => licenseDir.includes(name),
    )
  )
    throw new Error("Bundled license resources are incomplete.");
  if (signature.code !== 0)
    throw new Error(`Application code signature is invalid: ${signature.stderr.trim()}`);
  return verifiedArchitectures;
}

export async function verifyNativeArtifacts(
  root,
  expectedVersion,
  targetDirectory = path.join(root, "src-tauri/target"),
) {
  const packages = [];
  for (const { arch, target, suffix, dmg } of macOSArtifacts(expectedVersion)) {
    const bundle = path.join(targetDirectory, target, "release/bundle");
    const app = path.join(bundle, "macos/dayctl.app");
    const image = path.join(bundle, "dmg", dmg);
    if (!(await exists(path.join(app, "Contents/MacOS/dayctl"))))
      throw new Error(`Application executable missing from the ${suffix} bundle.`);
    if (!(await exists(image))) throw new Error(`DMG missing: ${dmg}`);
    const [, integrity] = await Promise.all([
      verifyBundle(app, expectedVersion, [arch]),
      run("hdiutil", ["verify", image], { inherit: false }),
    ]);
    if (integrity.code !== 0) throw new Error(integrity.stderr || "DMG integrity check failed.");
    packages.push({ suffix, bundle, app, dmg: image });
  }
  return packages;
}
