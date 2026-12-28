import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const roots = [];

export async function fixture({
  files = { LICENSE: "MIT license text\nCopyright 2025 Example" },
  versions = ["1.0.0"],
} = {}) {
  const root = await mkdtemp(join(tmpdir(), "dayctl-license-test-"));
  roots.push(root);
  const modules = join(root, "node_modules");
  const overrides = join(root, "overrides");
  await mkdir(modules);
  await mkdir(overrides);
  const paths = [];
  for (const [index, version] of versions.entries()) {
    const directory = join(modules, `example-${index}`);
    await mkdir(directory);
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify({ name: "example-package", version, license: "MIT" }),
    );
    for (const [filename, content] of Object.entries(files))
      await writeFile(join(directory, filename), content);
    paths.push(directory);
  }
  const report = {
    MIT: [{ name: "example-package", license: "MIT", versions, paths }],
  };
  return { root, modules, overrides, paths, report };
}
