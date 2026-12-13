export const allowedLicenses = new Set([
  "MIT",
  "Apache-2.0",
  "MIT OR Apache-2.0",
  "Apache-2.0 OR MIT",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
  "BlueOak-1.0.0",
]);

const fontExceptions = new Map(
  [
    ["@fontsource-variable/geist", "5.3.1"],
    ["@fontsource-variable/ibm-plex-sans", "5.3.1"],
    ["@fontsource-variable/inter", "5.3.1"],
    ["@fontsource-variable/jetbrains-mono", "5.3.1"],
  ].map(([name, version]) => [name, { license: "OFL-1.1", versions: new Set([version]) }]),
);

const developmentExceptions = new Map(
  [
    ["caniuse-lite", "CC-BY-4.0", ["1.0.30001829"]],
    ...[
      "lightningcss",
      "lightningcss-android-arm64",
      "lightningcss-darwin-arm64",
      "lightningcss-darwin-x64",
      "lightningcss-freebsd-x64",
      "lightningcss-linux-arm-gnueabihf",
      "lightningcss-linux-arm64-gnu",
      "lightningcss-linux-arm64-musl",
      "lightningcss-linux-x64-gnu",
      "lightningcss-linux-x64-musl",
      "lightningcss-win32-arm64-msvc",
      "lightningcss-win32-x64-msvc",
    ].map((name) => [name, "MPL-2.0", ["1.33.0"]]),
  ].map(([name, license, versions]) => [name, { license, versions: new Set(versions) }]),
);

export function isLicenseAllowed(name, license, production, version) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof license !== "string" ||
    !license.trim() ||
    typeof production !== "boolean" ||
    (version !== undefined && (typeof version !== "string" || !version.trim()))
  ) {
    return false;
  }

  if (allowedLicenses.has(license)) {
    return true;
  }

  const exception =
    fontExceptions.get(name) ?? (production ? undefined : developmentExceptions.get(name));

  return (
    exception?.license === license && typeof version === "string" && exception.versions.has(version)
  );
}
