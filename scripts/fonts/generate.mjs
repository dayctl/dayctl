import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fallbacks = new Set(["sans", "mono"]);

export function readFontManifest(root) {
  return JSON.parse(readFileSync(join(root, "config/fonts.json"), "utf8"));
}

export function validateFontManifest(manifest) {
  const ids = new Set();

  for (const font of manifest.fonts) {
    if (!idPattern.test(font.id ?? "")) throw new Error(`Invalid font id: ${font.id}`);
    if (ids.has(font.id)) throw new Error(`Duplicate font id: ${font.id}`);
    if (!font.label) throw new Error(`Missing font label: ${font.id}`);
    if (!fallbacks.has(font.fallback)) throw new Error(`Invalid font fallback: ${font.id}`);
    if (Boolean(font.family) !== Boolean(font.package)) {
      throw new Error(`A bundled font needs both family and package: ${font.id}`);
    }
    ids.add(font.id);
  }

  if (!ids.has(manifest.default)) throw new Error("The default font is not defined.");
  if (!manifest.subsets?.length) throw new Error("No font subsets are defined.");

  return manifest;
}

function fontFaces(root, font, subsets) {
  const directory = join(root, "node_modules", font.package);
  const slug = font.package.split("/").at(-1);
  const source = readFileSync(join(directory, "wght.css"), "utf8");

  return subsets.map((subset) => {
    const name = `${slug}-${subset}-wght-normal`;
    const block = source.split(`/* ${name} */`)[1]?.split("}")[0] ?? "";
    const weight = /font-weight: ([^;]+);/.exec(block)?.[1];
    const range = /unicode-range: ([^;]+);/.exec(block)?.[1];

    if (!weight || !range || !existsSync(join(directory, "files", `${name}.woff2`))) {
      throw new Error(`Missing font asset: ${font.package} ${name}`);
    }

    return `@font-face {
  font-family: "${font.family}";
  font-style: normal;
  font-weight: ${weight};
  font-display: block;
  src: url("/node_modules/${font.package}/files/${name}.woff2") format("woff2");
  unicode-range: ${range};
}`;
  });
}

function selection(font) {
  if (!font.family) return [];

  const tokens = font.fallback === "mono" ? ["sans", "mono"] : ["sans"];
  const declarations = tokens.map(
    (token) =>
      `  --font-family-${token}: "${font.family}", var(--font-family-system-${font.fallback});`,
  );

  return [
    `:root[data-font="${font.id}"] {\n${declarations.join("\n")}\n}`,
    `:root[data-calendar-font="${font.id}"] {\n  --font-family-calendar: "${font.family}", var(--font-family-system-${font.fallback});\n}`,
  ];
}

export function generateFontStyles(root, manifest = readFontManifest(root)) {
  const { fonts, subsets } = validateFontManifest(manifest);
  const bundled = fonts.filter((font) => font.package);

  return [
    ...bundled.flatMap((font) => fontFaces(root, font, subsets)),
    ...fonts.flatMap(selection),
  ].join("\n\n");
}
