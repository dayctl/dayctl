import { LICENSE_RESOURCE_FILES } from "../licenses/resources.mjs";

export function validateLicenseArchiveListing(listing, appName = "dayctl.app") {
  if (typeof listing !== "string" || !listing) throw new Error("Updater archive listing is empty.");
  const found = new Set();
  const members = listing.split("\n").filter(Boolean);

  for (const member of members) {
    const path = member.replace(/^\.\//, "").replace(/\/$/, "");
    const segments = path.split("/");
    if (
      !path ||
      path.startsWith("/") ||
      path.includes("\\") ||
      segments.some((segment) => !segment || segment === "." || segment === "..")
    ) {
      throw new Error("Updater archive contains an unsafe path.");
    }

    const prefix = `${appName}/Contents/Resources/licenses/`;
    if (path.startsWith(prefix)) {
      const filename = path.slice(prefix.length);
      if (!LICENSE_RESOURCE_FILES.includes(filename) || found.has(filename)) {
        throw new Error("Updater archive contains an unexpected license resource.");
      }
      found.add(filename);
    }
  }

  if (found.size !== LICENSE_RESOURCE_FILES.length) {
    throw new Error("Updater archive is missing required license resources.");
  }
  return true;
}

export function validateLicenseArchiveTypes(listing, appName = "dayctl.app") {
  if (typeof listing !== "string" || !listing)
    throw new Error("Updater archive type listing is empty.");
  const found = new Set();
  const expected = new Set(
    LICENSE_RESOURCE_FILES.map((filename) => `${appName}/Contents/Resources/licenses/${filename}`),
  );

  for (const line of listing.split("\n").filter(Boolean)) {
    for (const path of expected) {
      if (
        line.endsWith(` ${path}`) ||
        line.includes(` ${path} -> `) ||
        line.includes(` ${path} == `)
      ) {
        if (!line.startsWith("-"))
          throw new Error("Updater license resource is not a regular file.");
        if (found.has(path))
          throw new Error("Updater archive contains duplicate license resources.");
        found.add(path);
      }
    }
  }

  if (found.size !== expected.size)
    throw new Error("Updater archive is missing regular license resources.");
  return true;
}
