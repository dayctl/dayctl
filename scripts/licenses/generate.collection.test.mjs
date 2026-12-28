import { mkdir, rm, writeFile } from "node:fs/promises";

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { collectPackages, renderNotices } from "./generate.mjs";
import { roots, fixture } from "./generate.testSupport.mjs";

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("JavaScript notice collection", () => {
  it("includes actual license and notice files for exact package versions", async () => {
    const value = await fixture({
      files: { LICENSE: "MIT text", NOTICE: "Copyright 2025 Example" },
    });
    const packages = await collectPackages(value.report, new Set(["example-package@1.0.0"]), {
      modulesDirectory: value.modules,
      overridesDirectory: value.overrides,
      overrides: new Map(),
    });
    const output = renderNotices(packages);
    expect(output).toContain("example-package@1.0.0");
    expect(output).toContain("Declared license: MIT");
    expect(output).toContain("Copyright 2025 Example");
    expect(output).not.toContain(value.root);
  });

  it("deduplicates identical package instances but preserves multiple versions", async () => {
    const value = await fixture({ versions: ["1.0.0", "2.0.0"] });
    const duplicate = `${value.paths[0]}-duplicate`;
    await mkdir(duplicate);
    await writeFile(
      join(duplicate, "package.json"),
      JSON.stringify({ name: "example-package", version: "1.0.0", license: "MIT" }),
    );
    await writeFile(join(duplicate, "LICENSE"), "MIT license text\nCopyright 2025 Example");
    value.report.MIT[0].paths.push(duplicate);
    const packages = await collectPackages(
      value.report,
      new Set(["example-package@1.0.0", "example-package@2.0.0"]),
      {
        modulesDirectory: value.modules,
        overridesDirectory: value.overrides,
        overrides: new Map(),
      },
    );
    expect(packages.map(({ version }) => version)).toEqual(["1.0.0", "2.0.0"]);
    const reorderedReport = {
      MIT: [
        {
          ...value.report.MIT[0],
          versions: [...value.report.MIT[0].versions].reverse(),
          paths: [...value.report.MIT[0].paths].reverse(),
        },
      ],
    };
    const reordered = await collectPackages(
      reorderedReport,
      new Set(["example-package@1.0.0", "example-package@2.0.0"]),
      {
        modulesDirectory: value.modules,
        overridesDirectory: value.overrides,
        overrides: new Map(),
      },
    );
    expect(renderNotices(packages)).toBe(renderNotices(reordered));
  });
});
