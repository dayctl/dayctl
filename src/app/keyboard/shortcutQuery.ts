import { isApplePlatform } from "../../shared/platform";

const WORDS: Readonly<Record<string, string>> = {
  cmd: "mod",
  command: "mod",
  "⌘": "mod",
  super: "mod",
  win: "mod",
  control: "ctrl",
  "⌃": "ctrl",
  option: "alt",
  opt: "alt",
  "⌥": "alt",
  "⇧": "shift",
  esc: "escape",
  return: "enter",
  "↵": "enter",
  del: "delete",
  "↑": "arrowup",
  "↓": "arrowdown",
  "←": "arrowleft",
  "→": "arrowright",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
};

const fold = (word: string, exact: boolean) =>
  exact && word.length === 1 ? word : word.toLowerCase();

export function getQueryWords(
  query: string,
  apple: boolean = isApplePlatform(),
  exact = false,
): string[] {
  return query
    .replace(/[⌘⌃⌥⇧↑↓←→↵]/g, " $& ")
    .split(/[\s+]+/)
    .filter(Boolean)
    .map((raw) => {
      const word = fold(raw, exact);

      if (!apple && word === "ctrl") return "mod";
      if (apple && word === "meta") return "mod";

      return WORDS[word] ?? word;
    });
}

export function getSequenceWords(sequence: string, exact = false): string[] {
  return sequence
    .split(" ")
    .flatMap((token) => (token === "+" ? ["+"] : token.split(/\+(?=.)/)))
    .map((raw) => {
      const word = fold(raw, exact);

      return WORDS[word] ?? word;
    });
}

export function matchesShortcutQuery(
  query: string,
  text: string,
  sequences: readonly string[],
  exact = false,
  apple: boolean = isApplePlatform(),
): boolean {
  const lower = text.toLowerCase();
  const known = new Set(sequences.flatMap((sequence) => getSequenceWords(sequence, exact)));

  return getQueryWords(query, apple, exact).every(
    (word) => known.has(word) || (word.length > 1 && lower.includes(word.toLowerCase())),
  );
}
