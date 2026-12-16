import manifest from "../../../config/themes.json";

export type ThemeMode = "light" | "dark";

export interface ThemeSource {
  name: string;
  url: string;
  license: string;
}

export interface ThemeDefinition {
  id: string;
  label: string;
  names: Record<ThemeMode, string>;
  source?: ThemeSource;
  light: Record<string, string>;
  dark: Record<string, string>;
}

export const THEMES: readonly ThemeDefinition[] = manifest.themes;
export const DEFAULT_THEME_ID: string = manifest.default;

export function findTheme(id: unknown): ThemeDefinition | undefined {
  return THEMES.find((theme) => theme.id === id);
}
