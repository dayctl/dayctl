import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

import { changelogPlugin } from "./changelogPlugin.mjs";

let root;

const fixture = `# Changelog

## Unreleased

- **Added:** Unreleased test feature.

## 0.1.5 - 2026-12-07

- **Added:** Released test feature.

## 0.1.4

- **Fixed:** Historical test fix.
`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dayctl-changelog-"));

  writeFileSync(join(root, "CHANGELOG.md"), fixture, "utf8");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

it("embeds released entries only as deterministic virtual data", () => {
  const id = "\0virtual:dayctl-changelog";
  const source = changelogPlugin(root).load(id);

  expect(source).not.toContain("Unreleased test feature.");
  expect(source).toContain("Released test feature.");
  expect(source).toContain("Historical test fix.");
  expect(source).toContain('"version":"0.1.5"');
  expect(source).toContain('"version":"0.1.4"');
  expect(source).toBe(changelogPlugin(root).load(id));
});
