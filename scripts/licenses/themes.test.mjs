import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readThemeManifest } from "../themes/generate.mjs";
import { themeAttributionViolations } from "./themes.mjs";

const root = process.cwd();
const manifest = readThemeManifest(root);
const notices = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");

describe("theme attribution", () => {
  it("covers every palette source in the shipped notices", () => {
    expect(themeAttributionViolations(manifest, notices)).toEqual([]);
  });

  it("names a source and an allowed license for every theme except the default", () => {
    for (const theme of manifest.themes) {
      expect(Boolean(theme.source)).toBe(theme.id !== manifest.default);
    }
  });

  it("reports a missing source, text or disallowed license", () => {
    const [, dracula] = manifest.themes;
    const withSource = (source) => ({ themes: [{ ...dracula, source }] });

    expect(themeAttributionViolations(withSource(dracula.source), "")).toHaveLength(2);
    expect(
      themeAttributionViolations(
        withSource({ ...dracula.source, license: "GPL-3.0-only" }),
        notices,
      ),
    ).toContain("Dracula and Alucard: license GPL-3.0-only is not allowed");
    expect(
      themeAttributionViolations(
        withSource({ ...dracula.source, url: "https://example.invalid/palette" }),
        notices,
      ),
    ).toHaveLength(1);
  });
});
