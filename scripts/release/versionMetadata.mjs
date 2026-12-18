export function readVersionMetadata(files) {
  const packageVersion = JSON.parse(files["package.json"]).version;
  const tauriVersion = JSON.parse(files["src-tauri/tauri.conf.json"]).version;
  const cargoVersion = /^version\s*=\s*"([^"]+)"/m.exec(files["src-tauri/Cargo.toml"])?.[1];
  const cargoLockPackage = files["src-tauri/Cargo.lock"]
    .split(/(?=\[\[package\]\])/)
    .find((block) => /^name = "dayctl"$/m.test(block));
  const cargoLockVersion = /^version = "([^"]+)"/m.exec(cargoLockPackage ?? "")?.[1];
  const iosProject = /^\s*CFBundleShortVersionString:\s*(\S+)/m.exec(
    files["src-tauri/gen/apple/project.yml"],
  )?.[1];
  const iosProjectBuild = /^\s*CFBundleVersion:\s*"?([^"\s]+)"?/m.exec(
    files["src-tauri/gen/apple/project.yml"],
  )?.[1];
  const iosPlist = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(
    files["src-tauri/gen/apple/dayctl_iOS/Info.plist"],
  )?.[1];
  const iosPlistBuild = /<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/.exec(
    files["src-tauri/gen/apple/dayctl_iOS/Info.plist"],
  )?.[1];
  const versions = {
    "package.json": packageVersion,
    "tauri.conf.json": tauriVersion,
    "Cargo.toml": cargoVersion,
    "Cargo.lock": cargoLockVersion,
    "iOS project version": iosProject,
    "iOS project build": iosProjectBuild,
    "iOS plist version": iosPlist,
    "iOS plist build": iosPlistBuild,
  };

  const mismatches = Object.entries(versions).filter(([, value]) => value !== packageVersion);

  if (mismatches.length > 0) {
    const details = mismatches
      .map(
        ([source, value]) =>
          `${source}: expected ${packageVersion}, received ${value ?? "missing"}`,
      )
      .join("\n");

    throw new Error(`Application version metadata disagrees.\n${details}`);
  }

  return packageVersion;
}
