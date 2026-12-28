import { isApplePlatform } from "../../shared/platform";
import type { KeyboardProfile } from "./keymap";

const MAX_SEQUENCE = 4;
export const NAMED_KEYS = new Set([
  "Enter",
  "Escape",
  "Tab",
  "Space",
  "Backspace",
  "Delete",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
]);
export const MODIFIERS = ["Mod", "Ctrl", "Alt", "Meta", "Shift"] as const;
export const RESERVED_SEQUENCES: ReadonlySet<string> = new Set([
  "Mod+q",
  "Mod+h",
  "Mod+m",
  "Mod+w",
]);
export function getBindingToken(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "isComposing" | "keyCode"
  >,
  apple: boolean = isApplePlatform(),
): string | null {
  if (event.isComposing || event.keyCode === 229) return null;

  let key = event.key === " " ? "Space" : event.key;

  const mods: string[] = [];

  if (event.metaKey) mods.push(apple ? "Mod" : "Meta");
  if (event.ctrlKey) mods.push(apple ? "Ctrl" : "Mod");
  if (event.altKey) mods.push("Alt");

  const chord = mods.length > 0;

  if (key.length === 1 && chord) {
    const code = /^(?:Key([A-Z])|Digit(\d))$/.exec(event.code ?? "");

    key = key.charCodeAt(0) > 127 && code ? (code[1] ?? code[2]).toLowerCase() : key.toLowerCase();
  }

  const named = NAMED_KEYS.has(key);

  if (!named && key.length !== 1) return null;

  if (event.shiftKey && (named || chord)) mods.push("Shift");

  return [...mods, key].join("+");
}

export function isValidSequence(sequence: string, profile: KeyboardProfile): boolean {
  const tokens = sequence.split(" ");

  if (tokens.length > (profile === "vim" ? MAX_SEQUENCE : 1)) return false;

  return tokens.every((token) => {
    const parts = token === "+" ? ["+"] : token.split(/\+(?=.)/);
    const key = parts[parts.length - 1];
    const mods = parts.slice(0, -1);

    return (
      (key.length === 1 || NAMED_KEYS.has(key)) &&
      key !== " " &&
      mods.every((mod, index) => {
        const order = MODIFIERS.indexOf(mod as (typeof MODIFIERS)[number]);

        return order >= 0 && (index === 0 || order > MODIFIERS.indexOf(mods[index - 1] as never));
      })
    );
  });
}
