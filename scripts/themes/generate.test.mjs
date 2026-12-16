import { describe, expect, it } from "vitest";

import { generateThemeStyles, readThemeManifest, validateThemeManifest } from "./generate.mjs";

const root = process.cwd();
const manifest = readThemeManifest(root);
const [first, ...rest] = manifest.themes;
const withTheme = (theme) => ({ ...manifest, themes: [first, ...rest, theme] });
const copy = (value) => JSON.parse(JSON.stringify(value));

describe("theme manifest", () => {
  it("accepts the shipped themes in order", () => {
    expect(validateThemeManifest(manifest).themes.map((theme) => theme.id)).toEqual([
      "yellowey",
      "dracula",
      "catppuccin",
      "nord",
      "gruvbox",
      "solarized",
      "tokyo-night",
    ]);
  });

  it.each([
    ["duplicate id", { ...copy(rest[0]), id: "yellowey" }],
    ["unsafe id", { ...copy(rest[0]), id: 'x"]{' }],
    ["missing label", { ...copy(rest[0]), id: "x", label: "" }],
    ["missing license", { ...copy(rest[0]), id: "x", source: undefined }],
    ["missing variant name", { ...copy(rest[0]), id: "x", names: { light: "X" } }],
    ["incomplete palette", { ...copy(rest[0]), id: "x", dark: { background: "#000000" } }],
    [
      "unsafe color",
      { ...copy(rest[0]), id: "x", light: { ...rest[0].light, accent: "red;} body{" } },
    ],
  ])("rejects a %s", (_, theme) => {
    expect(() => validateThemeManifest(withTheme(theme))).toThrow();
  });

  it("rejects a missing default", () => {
    expect(() => validateThemeManifest({ ...manifest, default: "x" })).toThrow();
  });
});

describe("generated styles", () => {
  const styles = generateThemeStyles(root);

  it("is deterministic and local", () => {
    expect(generateThemeStyles(root)).toBe(styles);
    expect(styles).not.toMatch(/https?:|@import|url\(/);
  });

  it("scopes every theme by attribute so previews can reuse the same rules", () => {
    for (const theme of manifest.themes) {
      expect(styles).toContain(`[data-theme-family="${theme.id}"]`);
      expect(styles).toContain(`[data-theme-family="${theme.id}"][data-theme="dark"]`);
      expect(styles).toContain(`[data-theme-family="${theme.id}"][data-theme="system"]`);
    }
    expect(styles.match(/@media \(prefers-color-scheme: dark\)/g)).toHaveLength(
      manifest.themes.length,
    );
  });

  it("falls back to the default theme before a family is applied", () => {
    expect(styles).toContain(":root:not([data-theme-family])");
    expect(styles.match(/:root:not\(\[data-theme-family\]\)/g)).toHaveLength(3);
  });

  it("writes each palette value exactly where its token belongs", () => {
    const dracula = manifest.themes.find((theme) => theme.id === "dracula");

    expect(styles).toContain(`--background: ${dracula.dark.background};`);
    expect(styles).toContain(`--status-danger: ${dracula.light.danger};`);
    expect(styles).toContain(`--interactive-pressed: ${dracula.dark["accent-subtle"]};`);
    expect(styles).toContain("color-scheme: dark;");
  });
});
