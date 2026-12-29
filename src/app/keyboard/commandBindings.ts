import { isApplePlatform } from "../../shared/platform";
import { checkAliases, locateCommand } from "../commands/commandAliases";
import type { CommandAliases, CommandIssue } from "../commands/commandAliases";
import { getCommandDefinition } from "../commands/commandCatalog";
import { buildBindings, isPrefix, yieldsToUser } from "./keymap";
import { isValidSequence } from "./keymapSequences";
import { RESERVED_SEQUENCES } from "./keymapSequences";
import { MODIFIERS } from "./keymapSequences";
import { NAMED_KEYS } from "./keymapSequences";
import type { KeyboardProfile, KeymapOverrides } from "./keymap";
import type { CalendarKeyBinding } from "./keybindings";

export interface CommandKeyboardSettings {
  commandAliases: CommandAliases;
  keybindings: Readonly<Record<string, string>>;
  keymap: KeymapOverrides;
  vimEnabled: boolean;
}

const MODIFIER_NAMES: Readonly<Record<string, (typeof MODIFIERS)[number]>> = {
  mod: "Mod",
  cmd: "Mod",
  command: "Mod",
  super: "Mod",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  opt: "Alt",
  option: "Alt",
  meta: "Meta",
  shift: "Shift",
};

const KEY_NAMES: ReadonlyMap<string, string> = new Map([
  ...[...NAMED_KEYS].map((name) => [name.toLowerCase(), name] as const),
  ["esc", "Escape"],
  ["return", "Enter"],
  ["up", "ArrowUp"],
  ["down", "ArrowDown"],
  ["left", "ArrowLeft"],
  ["right", "ArrowRight"],
]);

function normalizeToken(token: string, apple: boolean): string {
  const parts = token.split(/\+(?=.)/);
  const key = parts.pop() ?? "";
  const primary = apple ? "Meta" : "Ctrl";
  const modifiers = parts.map((part) => {
    const modifier = MODIFIER_NAMES[part.toLowerCase()] ?? part;

    return modifier === primary ? "Mod" : modifier;
  });
  const named = KEY_NAMES.get(key.toLowerCase());

  if (!named && key.length === 1 && modifiers.length === 1 && modifiers[0] === "Shift") {
    return key.toUpperCase();
  }

  modifiers.sort((left, right) => MODIFIERS.indexOf(left) - MODIFIERS.indexOf(right));

  return [...modifiers, named ?? (modifiers.length > 0 ? key.toLowerCase() : key)].join("+");
}

export function normalizeSequence(text: string, apple: boolean = isApplePlatform()): string {
  return text
    .trim()
    .split(/\s+/)
    .map((token) => normalizeToken(token, apple))
    .join(" ");
}

function findSequenceIssue(sequence: string, profile: KeyboardProfile): string | null {
  if (RESERVED_SEQUENCES.has(sequence)) return "This shortcut is reserved by the system.";
  if (isValidSequence(sequence, profile)) return null;

  return isValidSequence(sequence, "vim")
    ? "Shortcuts with several keys need the Vim keyboard profile."
    : "This is not a valid shortcut.";
}

export function resolveCommandKeyboard({
  commandAliases,
  keybindings,
  keymap,
  vimEnabled,
}: CommandKeyboardSettings): {
  aliases: CommandAliases;
  bindings: CalendarKeyBinding[];
  aliasIssues: CommandIssue[];
  bindingIssues: CommandIssue[];
} {
  const profile: KeyboardProfile = vimEnabled ? "vim" : "standard";
  const { valid: aliases, issues: aliasIssues } = checkAliases(commandAliases);
  const bindingIssues: CommandIssue[] = [];
  const bindings: CalendarKeyBinding[] = [];
  const existing = buildBindings(profile, keymap).filter(
    ({ command, modes }) =>
      !command.startsWith("editor.") && !yieldsToUser(command) && modes.includes("normal"),
  );

  for (const [key, line] of Object.entries(keybindings)) {
    const sequence = normalizeSequence(key);
    const keys = sequence.split(" ");
    const located = locateCommand(line, aliases);
    const conflict = [...existing, ...bindings].find(
      (binding) => isPrefix(keys, binding.keys) || isPrefix(binding.keys, keys),
    );
    const message =
      findSequenceIssue(sequence, profile) ??
      (conflict ? `This shortcut is already used by “${conflict.description}”.` : null) ??
      (located.ok ? null : located.message);

    if (message || !located.ok) {
      bindingIssues.push({ key, message: message ?? "" });
      continue;
    }

    const { id, argument } = located.command;
    const definition = getCommandDefinition(id);

    if (argument && !definition.argument) {
      bindingIssues.push({ key, message: `${located.command.name} takes no arguments.` });
      continue;
    }

    bindings.push({
      keys,
      modes: ["normal"],
      command: id,
      argument,
      group: "Custom shortcuts",
      description: argument ? `${definition.label}: ${argument}` : definition.label,
    });
  }

  return { aliases, bindings, aliasIssues, bindingIssues };
}
