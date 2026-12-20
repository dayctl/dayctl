import { DEFAULT_FONT_ID, findFont } from "./fonts";

const LOAD_SAMPLE = "Aa Čř";

export type FontTarget = "font" | "calendarFont";

export function applyFont(id: string, target: FontTarget = "font"): () => void {
  const root = document.documentElement;
  const fontId = findFont(id) ? id : DEFAULT_FONT_ID;
  const family = findFont(fontId)?.family;
  let superseded = false;
  const apply = () => {
    if (!superseded) root.dataset[target] = fontId;
  };

  if (!root.dataset[target] || !family || !document.fonts) {
    apply();
  } else {
    void document.fonts.load(`1em "${family}"`, LOAD_SAMPLE).then(apply, apply);
  }

  return () => {
    superseded = true;
  };
}
