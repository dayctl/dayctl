import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readThemeManifest } from "../themes/generate.mjs";
import { allowedLicenses } from "./policy.mjs";

export function themeAttributionViolations(manifest, notices) {
  const violations = [];

  for (const theme of manifest.themes) {
    if (!theme.source) continue;
    const { name, url, license } = theme.source;

    if (!allowedLicenses.has(license))
      violations.push(`${name}: license ${license} is not allowed`);
    const row = notices.split("\n").find((line) => line.includes(url));
    const cells = row?.split("|").map((cell) => cell.trim()) ?? [];

    if (!row) violations.push(`${name}: ${url} is missing from the notices`);
    else if (!cells.includes(license)) violations.push(`${name}: the notices list another license`);
    if (!notices.includes(`### ${licenseHeading(license)}`)) {
      violations.push(`${name}: the ${license} text is missing from the notices`);
    }
  }

  return violations;
}

function licenseHeading(license) {
  return license === "MIT" ? "MIT License" : "Apache License 2.0";
}

export function checkThemeAttribution(root) {
  const violations = themeAttributionViolations(
    readThemeManifest(root),
    readFileSync(join(root, "THIRD_PARTY_NOTICES.md"), "utf8"),
  );

  if (violations.length > 0) {
    console.error("\nTheme attribution violations:");
    for (const violation of violations) console.error(`  - ${violation}`);
    return false;
  }

  console.log("Theme attribution check passed.");
  return true;
}
