import { useMediaQuery } from "../../shared/useMediaQuery";
import type { Preferences } from "./preferenceDefaults";

export function useDarkMode({ appearance }: Pick<Preferences, "appearance">): boolean {
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");

  return appearance === "system" ? systemDark : appearance === "dark";
}

export function useActiveTheme(
  preferences: Pick<Preferences, "appearance" | "theme" | "darkTheme">,
): string {
  return useDarkMode(preferences) ? preferences.darkTheme : preferences.theme;
}
