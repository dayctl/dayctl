import { describe, expect, it } from "vitest";
import { isLicenseAllowed } from "./policy.mjs";

describe("license policy", () => {
  it.each([
    "MIT",
    "Apache-2.0",
    "MIT OR Apache-2.0",
    "Apache-2.0 OR MIT",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "0BSD",
    "BlueOak-1.0.0",
  ])("allows %s in production and development", (license) => {
    expect(isLicenseAllowed("example", license, true)).toBe(true);
    expect(isLicenseAllowed("example", license, false)).toBe(true);
  });

  it.each([
    "GPL-2.0-only",
    "GPL-3.0-only",
    "AGPL-3.0-only",
    "LGPL-2.1-only",
    "UNLICENSED",
    "UNKNOWN",
    "SEE LICENSE IN LICENSE",
    "MIT AND GPL-3.0-only",
    "",
    null,
    undefined,
  ])("rejects unapproved license %s", (license) => {
    expect(isLicenseAllowed("example", license, true)).toBe(false);
    expect(isLicenseAllowed("example", license, false)).toBe(false);
  });

  it.each([
    ["caniuse-lite", "CC-BY-4.0"],
    ["lightningcss", "MPL-2.0"],
    ["lightningcss-darwin-arm64", "MPL-2.0"],
    ["lightningcss-darwin-x64", "MPL-2.0"],
  ])("allows %s only in development", (name, license) => {
    const version = name === "caniuse-lite" ? "1.0.30001829" : "1.33.0";
    expect(isLicenseAllowed(name, license, false, version)).toBe(true);
    expect(isLicenseAllowed(name, license, true, version)).toBe(false);
  });

  it("rejects MPL-2.0 for unapproved packages", () => {
    expect(isLicenseAllowed("unknown-package", "MPL-2.0", false)).toBe(false);
  });

  it("rejects CC-BY-4.0 for unapproved packages", () => {
    expect(isLicenseAllowed("unknown-package", "CC-BY-4.0", false)).toBe(false);
  });

  it("rejects changed licenses for development exceptions", () => {
    expect(isLicenseAllowed("lightningcss", "GPL-3.0-only", false, "1.33.0")).toBe(false);
  });

  it("rejects package names resembling approved exceptions", () => {
    expect(isLicenseAllowed("lightningcss-custom", "MPL-2.0", false, "1.33.0")).toBe(false);
  });

  it("rejects unreviewed development exception versions", () => {
    expect(isLicenseAllowed("caniuse-lite", "CC-BY-4.0", false, "1.0.30001830")).toBe(false);
    expect(isLicenseAllowed("lightningcss", "MPL-2.0", false, "1.34.0")).toBe(false);
  });

  it.each(["", " ", null, undefined, 123])("rejects invalid package name %s", (name) => {
    expect(isLicenseAllowed(name, "MIT", true)).toBe(false);
    expect(isLicenseAllowed(name, "MIT", false)).toBe(false);
  });

  it.each([null, undefined, "", 0, 1, "false", "true"])(
    "rejects invalid production scope %s",
    (production) => {
      expect(isLicenseAllowed("example", "MIT", production)).toBe(false);
      expect(isLicenseAllowed("lightningcss", "MPL-2.0", production)).toBe(false);
    },
  );
});

describe("bundled font licenses", () => {
  it("allows the pinned font packages under OFL", () => {
    expect(isLicenseAllowed("@fontsource-variable/inter", "OFL-1.1", true, "5.3.1")).toBe(true);
  });

  it("rejects OFL elsewhere and unreviewed versions", () => {
    expect(isLicenseAllowed("other-font", "OFL-1.1", true, "1.0.0")).toBe(false);
    expect(isLicenseAllowed("@fontsource-variable/inter", "OFL-1.1", true, "9.9.9")).toBe(false);
    expect(isLicenseAllowed("@fontsource-variable/inter", "MPL-2.0", true, "5.3.1")).toBe(false);
  });
});
