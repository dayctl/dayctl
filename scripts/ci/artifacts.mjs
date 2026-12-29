import path from "node:path";
import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";

function run(command, args) {
  const { status, stdout, stderr } = spawnSync(command, args, { encoding: "utf8" });
  return { code: status ?? 1, stdout: stdout ?? "", stderr: stderr ?? "" };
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
      run("lipo", ["-archs", binary]),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleIdentifier", plistPath]),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleShortVersionString", plistPath]),
      run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleExecutable", plistPath]),
      readdir(path.join(app, "Contents/Resources/licenses")).catch(() => []),
      run("codesign", ["--verify", "--deep", "--strict", app]),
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
