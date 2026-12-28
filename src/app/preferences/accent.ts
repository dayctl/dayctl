import { DEFAULT_THEME_ID } from "../../design-system/themes/themes";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";
import { THEME_ACCENT } from "./preferenceOptions";
import { SYSTEM_ACCENT } from "./preferenceOptions";
import { AUTOMATIC_ACCENT } from "./preferenceOptions";

const FALLBACK_SYSTEM_ACCENT = "#007aff";

export function resolveAccentSource(accent: string, theme: string): string {
  if (accent !== AUTOMATIC_ACCENT) return accent;

  return theme === DEFAULT_THEME_ID ? SYSTEM_ACCENT : THEME_ACCENT;
}

export function chooseAccentSource(source: string, theme: string): string {
  return resolveAccentSource(AUTOMATIC_ACCENT, theme) === source ? AUTOMATIC_ACCENT : source;
}

export function getSystemAccent(system: SystemAppearance | null): string {
  return system?.accent ?? FALLBACK_SYSTEM_ACCENT;
}

export function resolveAccent(
  accent: string,
  theme: string,
  system: SystemAppearance | null,
): string | null {
  const source = resolveAccentSource(accent, theme);

  if (source === THEME_ACCENT) return null;

  return source === SYSTEM_ACCENT ? getSystemAccent(system) : source;
}
