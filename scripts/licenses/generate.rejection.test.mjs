import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { collectPackages } from "./generate.mjs";
import { roots, fixture } from "./generate.testSupport.mjs";

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("JavaScript notice collection", () => {
  it("rejects package metadata conflicts and missing reports", async () => {
    const value = await fixture();
    await expect(
      collectPackages(
        { ...value.report, ISC: value.report.MIT },
        new Set(["example-package@1.0.0"]),
        {
          modulesDirectory: value.modules,
          overridesDirectory: value.overrides,
          overrides: new Map(),
        },
      ),
    ).rejects.toThrow();
    await expect(
      collectPackages(value.report, new Set(["missing@1.0.0"]), {
        modulesDirectory: value.modules,
        overridesDirectory: value.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/Missing package metadata/);
  });

  it("rejects different license records for duplicate package instances", async () => {
    const value = await fixture();
    const duplicate = join(value.modules, "duplicate");
    await mkdir(duplicate);
    await writeFile(
      join(duplicate, "package.json"),
      JSON.stringify({ name: "example-package", version: "1.0.0", license: "MIT" }),
    );
    await writeFile(join(duplicate, "LICENSE"), "Different MIT text");
    value.report.MIT[0].paths.push(duplicate);
    await expect(
      collectPackages(value.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: value.modules,
        overridesDirectory: value.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/Conflicting license records/);
  });

  it("rejects paths outside node_modules and symlinked license files", async () => {
    const value = await fixture();
    const outside = join(value.root, "outside");
    await mkdir(outside);
    await writeFile(
      join(outside, "package.json"),
      JSON.stringify({ name: "example-package", version: "1.0.0", license: "MIT" }),
    );
    await writeFile(join(outside, "LICENSE"), "MIT text");
    const escaped = { MIT: [{ ...value.report.MIT[0], paths: [outside] }] };
    await expect(
      collectPackages(escaped, new Set(["example-package@1.0.0"]), {
        modulesDirectory: value.modules,
        overridesDirectory: value.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/escapes/);

    const linkValue = await fixture({ files: {} });
    await writeFile(join(linkValue.root, "external-license"), "MIT text");
    await symlink(join(linkValue.root, "external-license"), join(linkValue.paths[0], "LICENSE"));
    await expect(
      collectPackages(linkValue.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: linkValue.modules,
        overridesDirectory: linkValue.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/file type/);
  });

  it("rejects symlinked package manifests and empty or malformed license files", async () => {
    const manifestValue = await fixture();
    const manifestPath = join(manifestValue.paths[0], "package.json");
    const realManifest = join(manifestValue.root, "manifest.json");
    await writeFile(realManifest, await readFile(manifestPath));
    await rm(manifestPath);
    await symlink(realManifest, manifestPath);
    await expect(
      collectPackages(manifestValue.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: manifestValue.modules,
        overridesDirectory: manifestValue.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/manifest/);

    for (const text of ["", "\u0000corrupt"]) {
      const licenseValue = await fixture({ files: { LICENSE: text } });
      await expect(
        collectPackages(licenseValue.report, new Set(["example-package@1.0.0"]), {
          modulesDirectory: licenseValue.modules,
          overridesDirectory: licenseValue.overrides,
          overrides: new Map(),
        }),
      ).rejects.toThrow(/license file|license text/);
    }
  });

  it("requires non-empty original license text and validates version-specific overrides", async () => {
    const noLicense = await fixture({ files: { "LICENSE.spdx": "SPDXVersion: SPDX-2.1" } });
    await expect(
      collectPackages(noLicense.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: noLicense.modules,
        overridesDirectory: noLicense.overrides,
        overrides: new Map(),
      }),
    ).rejects.toThrow(/Missing license text/);

    const withOverride = await fixture({ files: {} });
    const overrideDirectory = join(withOverride.overrides, "reviewed");
    await mkdir(overrideDirectory);
    await writeFile(join(overrideDirectory, "LICENSE"), "MIT reviewed override");
    const overrides = new Map([
      ["example-package@1.0.0", { directory: "reviewed", files: ["LICENSE"], license: "MIT" }],
    ]);
    await expect(
      collectPackages(withOverride.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: withOverride.modules,
        overridesDirectory: withOverride.overrides,
        overrides,
      }),
    ).resolves.toHaveLength(1);
    overrides.get("example-package@1.0.0").license = "Apache-2.0";
    await expect(
      collectPackages(withOverride.report, new Set(["example-package@1.0.0"]), {
        modulesDirectory: withOverride.modules,
        overridesDirectory: withOverride.overrides,
        overrides,
      }),
    ).rejects.toThrow(/override mismatch/);
  });
});
