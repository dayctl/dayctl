import { describe, expect, it } from "vitest";
import { LICENSE_RESOURCE_FILES } from "../licenses/resources.mjs";
import { validateLicenseArchiveListing, validateLicenseArchiveTypes } from "./licenseArchive.mjs";

const listing = [
  "dayctl.app/Contents/MacOS/dayctl",
  ...LICENSE_RESOURCE_FILES.map((filename) => `dayctl.app/Contents/Resources/licenses/${filename}`),
].join("\n");

describe("updater license resource verification", () => {
  it("requires every generated license resource in the app archive", () => {
    expect(validateLicenseArchiveListing(listing)).toBe(true);
    expect(() => validateLicenseArchiveListing(listing.replace(/[^\n]*node\.txt\n?/, ""))).toThrow(
      /missing/,
    );
  });

  it("rejects unsafe and unexpected archive members", () => {
    expect(() => validateLicenseArchiveListing(`${listing}\n../outside`)).toThrow(/unsafe/);
    expect(() => validateLicenseArchiveListing(`${listing}\n/absolute/path`)).toThrow(/unsafe/);
    expect(() =>
      validateLicenseArchiveListing(`${listing}\ndayctl.app/Contents/Resources/licenses/extra.txt`),
    ).toThrow(/unexpected/);
    expect(() => validateLicenseArchiveListing(`${listing}\n${listing.split("\n")[1]}`)).toThrow(
      /unexpected/,
    );
  });

  it("requires license resources to be regular files", () => {
    const types = LICENSE_RESOURCE_FILES.map(
      (filename) =>
        `-rw-r--r--  0/0 12 2026-01-01 00:00 dayctl.app/Contents/Resources/licenses/${filename}`,
    ).join("\n");
    expect(validateLicenseArchiveTypes(types)).toBe(true);
    expect(() => validateLicenseArchiveTypes(types.replace("-rw-r--r--", "lrwxrwxrwx"))).toThrow(
      /regular file/,
    );
    expect(() => validateLicenseArchiveTypes(types.replace(/[^\n]*node\.txt\n?/, ""))).toThrow(
      /missing/,
    );
  });
});
