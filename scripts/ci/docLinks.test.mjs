import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkDocumentationLinks } from "./docLinks.mjs";

const directories = [];
async function fixture(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), "dayctl-doclinks-"));
  directories.push(root);
  for (const [file, content] of Object.entries(files)) {
    const full = path.join(root, file);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
  await mkdir(path.join(root, "docs"), { recursive: true });
  return root;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("checkDocumentationLinks", () => {
  it("passes a document with only valid links, anchors and images", async () => {
    const root = await fixture({
      "README.md": "# Title\n\nSee [docs](docs/guide.md#setup) and ![logo](assets/logo.png).\n",
      "docs/guide.md": "## Setup\n",
      "assets/logo.png": "",
    });
    expect(await checkDocumentationLinks(root)).toEqual([]);
  });

  it("flags a relative link to a file that does not exist", async () => {
    const root = await fixture({ "README.md": "[gone](docs/missing.md)\n" });
    expect(await checkDocumentationLinks(root)).toEqual([
      "README.md: docs/missing.md -> file not found",
    ]);
  });

  it("flags an anchor that does not match any heading in the target file", async () => {
    const root = await fixture({
      "README.md": "[bad](docs/guide.md#nope)\n",
      "docs/guide.md": "## Setup\n",
    });
    expect(await checkDocumentationLinks(root)).toEqual([
      'README.md: docs/guide.md#nope -> anchor "nope" not found',
    ]);
  });

  it("resolves a same-page anchor against the file's own headings", async () => {
    const root = await fixture({ "README.md": "## Install\n\n[jump](#install)\n" });
    expect(await checkDocumentationLinks(root)).toEqual([]);
  });

  it("flags a missing same-page anchor", async () => {
    const root = await fixture({ "README.md": "[jump](#nowhere)\n" });
    expect(await checkDocumentationLinks(root)).toEqual([
      'README.md: #nowhere -> anchor "nowhere" not found',
    ]);
  });

  it("ignores http(s) and mailto links", async () => {
    const root = await fixture({
      "README.md": "[site](https://example.com) [mail](mailto:a@b.com)\n",
    });
    expect(await checkDocumentationLinks(root)).toEqual([]);
  });

  it("checks image references the same way as links", async () => {
    const root = await fixture({ "README.md": "![missing](assets/none.png)\n" });
    expect(await checkDocumentationLinks(root)).toEqual([
      "README.md: assets/none.png -> file not found",
    ]);
  });

  it("checks every root and docs/ Markdown file, not just README", async () => {
    const root = await fixture({
      "CONTRIBUTING.md": "[gone](docs/x.md)\n",
      "docs/guide.md": "[also gone](nope.md)\n",
    });
    const problems = await checkDocumentationLinks(root);
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).toContain("CONTRIBUTING.md");
    expect(problems.join("\n")).toContain("guide.md");
  });
});
