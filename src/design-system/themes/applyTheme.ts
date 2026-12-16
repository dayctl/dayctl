import { DEFAULT_THEME_ID, findTheme } from "./themes";

export function applyTheme(id: string): void {
  document.documentElement.dataset.themeFamily = findTheme(id) ? id : DEFAULT_THEME_ID;
}
