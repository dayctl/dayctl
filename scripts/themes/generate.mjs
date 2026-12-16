import { readFileSync } from "node:fs";
import { join } from "node:path";

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const colorPattern = /^(?:#[0-9a-f]{6}|rgb\(0 0 0 \/ \d{1,3}%\))$/;
const modes = ["light", "dark"];

export const TOKEN_VARIABLES = {
  background: "--background",
  surface: "--surface",
  "surface-muted": "--surface-muted",
  "surface-hover": "--surface-hover",
  text: "--text-primary",
  "text-secondary": "--text-secondary",
  "text-tertiary": "--text-tertiary",
  border: "--border",
  "border-strong": "--border-strong",
  accent: "--accent",
  "accent-foreground": "--accent-foreground",
  "accent-subtle": "--accent-subtle",
  disabled: "--interactive-disabled",
  overlay: "--overlay",
  success: "--status-success",
  "success-subtle": "--status-success-subtle",
  warning: "--status-warning",
  "warning-subtle": "--status-warning-subtle",
  danger: "--status-danger",
  "danger-subtle": "--status-danger-subtle",
  info: "--status-info",
  "info-subtle": "--status-info-subtle",
  ...Object.fromEntries(
    ["yellow", "green", "blue", "purple", "red", "gray"].flatMap((hue) => [
      [`event-${hue}`, `--event-${hue}`],
      [`event-${hue}-text`, `--event-${hue}-text`],
    ]),
  ),
  "time-grid-now": "--time-grid-now-color",
};

export function readThemeManifest(root) {
  return JSON.parse(readFileSync(join(root, "config/themes.json"), "utf8"));
}

export function validateThemeManifest(manifest) {
  const ids = new Set();
  const tokens = Object.keys(TOKEN_VARIABLES).sort();

  for (const theme of manifest.themes) {
    if (!idPattern.test(theme.id ?? "")) throw new Error(`Invalid theme id: ${theme.id}`);
    if (ids.has(theme.id)) throw new Error(`Duplicate theme id: ${theme.id}`);
    if (!theme.label) throw new Error(`Missing theme label: ${theme.id}`);
    if (theme.id !== manifest.default && !theme.source?.license) {
      throw new Error(`Missing theme license: ${theme.id}`);
    }

    for (const mode of modes) {
      if (!theme.names?.[mode]) throw new Error(`Missing ${mode} name: ${theme.id}`);
      const palette = theme[mode] ?? {};
      if (JSON.stringify(Object.keys(palette).sort()) !== JSON.stringify(tokens)) {
        throw new Error(`Incomplete ${mode} palette: ${theme.id}`);
      }
      for (const [token, value] of Object.entries(palette)) {
        if (!colorPattern.test(value)) throw new Error(`Invalid ${theme.id} ${mode} ${token}`);
      }
    }
    ids.add(theme.id);
  }

  if (!ids.has(manifest.default)) throw new Error("The default theme is not defined.");

  return manifest;
}

function block(selectors, palette, mode, indent = "") {
  const lines = Object.entries(TOKEN_VARIABLES).map(
    ([token, variable]) => `  ${variable}: ${palette[token]};`,
  );
  const body = [
    `  color-scheme: ${mode};`,
    ...lines,
    `  --interactive-hover: ${palette["surface-hover"]};`,
    `  --interactive-pressed: ${palette["accent-subtle"]};`,
  ];

  return [`${selectors.join(",\n")} {`, ...body, "}"].map((line) => `${indent}${line}`).join("\n");
}

function themeRules(theme, isDefault) {
  const family = `[data-theme-family="${theme.id}"]`;
  const bare = ":root:not([data-theme-family])";
  const light = isDefault ? [family, bare] : [family];
  const dark = isDefault
    ? [`${family}[data-theme="dark"]`, `${bare}[data-theme="dark"]`]
    : [`${family}[data-theme="dark"]`];
  const system = isDefault
    ? [
        `${family}[data-theme="system"]`,
        `${bare}:not([data-theme="light"]):not([data-theme="dark"])`,
      ]
    : [`${family}[data-theme="system"]`];

  return [
    block(light, theme.light, "light"),
    block(dark, theme.dark, "dark"),
    `@media (prefers-color-scheme: dark) {\n${block(system, theme.dark, "dark", "  ")}\n}`,
  ];
}

export function generateThemeStyles(root, manifest = readThemeManifest(root)) {
  const { themes, default: defaultId } = validateThemeManifest(manifest);

  return themes.flatMap((theme) => themeRules(theme, theme.id === defaultId)).join("\n\n");
}
