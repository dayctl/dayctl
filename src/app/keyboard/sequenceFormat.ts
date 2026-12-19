import { isApplePlatform } from "../../shared/platform";

const SYMBOLS: Readonly<Record<string, string>> = {
  Mod: "⌘",
  Ctrl: "⌃",
  Alt: "⌥",
  Meta: "⌘",
  Shift: "⇧",
  Enter: "↵",
  Escape: "Esc",
  Space: "Space",
  Backspace: "⌫",
  Delete: "⌦",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

const PLAIN: Readonly<Record<string, string>> = {
  Mod: "Ctrl",
  Ctrl: "Ctrl",
  Alt: "Alt",
  Meta: "Win",
  Shift: "Shift",
  Enter: "Enter",
  Backspace: "Backspace",
  Delete: "Delete",
};

export function formatSequence(sequence: string, apple: boolean = isApplePlatform()): string {
  return sequence
    .split(" ")
    .map((token) => {
      const parts = token === "+" ? ["+"] : token.split(/\+(?=.)/);

      return apple ? getCaps(parts, true).join(" ") : getCaps(parts, false).join("+");
    })
    .join(" ");
}

function getCaps(parts: string[], apple: boolean): string[] {
  return parts.map((part) => {
    const cap = (apple ? SYMBOLS[part] : (PLAIN[part] ?? SYMBOLS[part])) ?? part;

    return parts.length > 1 && cap.length === 1 ? cap.toUpperCase() : cap;
  });
}

export function getKeycaps(sequence: string, apple: boolean = isApplePlatform()): string[][] {
  return sequence
    .split(" ")
    .map((token) => getCaps(token === "+" ? ["+"] : token.split(/\+(?=.)/), apple));
}
