import { DEFAULT_THEME_ID, findTheme } from "./themes";

export type ThemeAppearance = "system" | "light" | "dark";

export function resolveThemeFamily(
  light: string,
  dark: string,
  appearance: ThemeAppearance,
): string {
  const prefersDark =
    appearance === "dark" ||
    (appearance === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches === true);

  const id = prefersDark ? dark : light;

  return findTheme(id) ? id : DEFAULT_THEME_ID;
}

export function applyTheme(
  light: string,
  dark: string = light,
  appearance: ThemeAppearance = "system",
): () => void {
  const update = () => {
    document.documentElement.dataset.themeFamily = resolveThemeFamily(light, dark, appearance);
  };

  update();

  if (appearance !== "system" || typeof window === "undefined" || !window.matchMedia) {
    return () => undefined;
  }

  const query = window.matchMedia("(prefers-color-scheme: dark)");

  query.addEventListener("change", update);

  return () => query.removeEventListener("change", update);
}
