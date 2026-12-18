import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./process.mjs";

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function verifyBundle(app, expectedVersion) {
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
  if (
    architectures.code !== 0 ||
    !["arm64", "x86_64"].every((cpu) => architectures.stdout.includes(cpu))
  )
    throw new Error("Application does not contain both arm64 and x86_64 architectures.");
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
  return architectures.stdout.trim();
}

export async function verifyNativeArtifacts(
  root,
  expectedVersion,
  targetDirectory = path.join(root, "src-tauri/target"),
) {
  const bundle = path.join(targetDirectory, "universal-apple-darwin/release/bundle");
  const appDir = path.join(bundle, "macos");
  const dmgDir = path.join(bundle, "dmg");
  const app = path.join(appDir, "dayctl.app");
  if (!(await exists(path.join(app, "Contents/MacOS/dayctl"))))
    throw new Error("Application executable missing from .app bundle.");
  const dmg = (await readdir(dmgDir).catch(() => [])).find((name) => name.endsWith(".dmg"));
  if (!dmg) throw new Error("Universal DMG missing.");
  const [architectures, verifyDmg] = await Promise.all([
    verifyBundle(app, expectedVersion),
    run("hdiutil", ["verify", path.join(dmgDir, dmg)], { inherit: false }),
  ]);
  if (verifyDmg.code !== 0) throw new Error(verifyDmg.stderr || "DMG integrity check failed.");
  const metadata = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  return {
    app,
    dmg: path.join(dmgDir, dmg),
    version: metadata.version,
    architectures,
  };
}
