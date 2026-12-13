import { describe, expect, it } from "vitest";

import { generateFontStyles, readFontManifest, validateFontManifest } from "./generate.mjs";

const root = process.cwd();
const manifest = readFontManifest(root);
const withFont = (font) => ({ ...manifest, fonts: [...manifest.fonts, font] });

describe("font manifest", () => {
  it("accepts the shipped fonts in order", () => {
    expect(validateFontManifest(manifest).fonts.map((font) => font.id)).toEqual([
      "system",
      "inter",
      "geist",
      "ibm-plex-sans",
      "jetbrains-mono",
    ]);
  });

  it.each([
    ["duplicate id", withFont({ id: "inter", label: "Inter", fallback: "sans" })],
    ["unsafe id", withFont({ id: 'x"]{', label: "X", fallback: "sans" })],
    ["missing label", withFont({ id: "x", fallback: "sans" })],
    ["unknown fallback", withFont({ id: "x", label: "X", fallback: "serif" })],
    ["family without files", withFont({ id: "x", label: "X", fallback: "sans", family: "X" })],
    ["missing default", { ...manifest, default: "x" }],
    ["no subsets", { ...manifest, subsets: [] }],
  ])("rejects a %s", (_, invalid) => {
    expect(() => validateFontManifest(invalid)).toThrow();
  });

  it("rejects a subset the package does not ship", () => {
    expect(() => generateFontStyles(root, { ...manifest, subsets: ["klingon"] })).toThrow(
      "Missing font asset",
    );
  });
});

describe("generated styles", () => {
  const styles = generateFontStyles(root);

  it("is deterministic and local", () => {
    expect(generateFontStyles(root)).toBe(styles);
    expect(styles).not.toMatch(/https?:|@import/);
  });

  it("declares Latin and Latin Extended faces for each bundled font only", () => {
    expect(styles.match(/@font-face/g)).toHaveLength(8);
    expect(styles.match(/url\("[^"]+"\)/g).every((url) => /-latin(-ext)?-wght-/.test(url))).toBe(
      true,
    );
    expect(styles).not.toContain('data-font="system"');
  });

  it("replaces the monospace stack only for a monospace font", () => {
    expect(styles.match(/--font-family-mono:/g)).toHaveLength(1);
    expect(styles).toMatch(/data-font="jetbrains-mono"[^}]*--font-family-mono:/);
  });
});
