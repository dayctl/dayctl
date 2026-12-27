import type { CommandId } from "../commands/command.types";
import { isApplePlatform } from "../../shared/platform";
export { formatSequence } from "./sequenceFormat";
import { META, STANDARD_DEFAULTS, VIM_DEFAULTS } from "./keymapDefaults";
import type { CalendarKeyBinding } from "./keybindings";
import type { KeyboardMode } from "./keyboardEngine";

export type KeyboardProfile = "standard" | "vim";

export type KeymapOverrides = Partial<Record<KeyboardProfile, Record<string, readonly string[]>>>;

export const APPLICATION_COMMANDS: ReadonlySet<CommandId> = new Set([
  "settings.open",
  "search.open",
  "palette.open",
  "calendar.open",
]);

const YIELDING_COMMANDS: ReadonlySet<string> = new Set([
  "search.open",
  "palette.open",
  "commandLine.open",
]);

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

type KeymapContext = "app" | "editor" | "calendar";

function getContext(id: string): KeymapContext {
  return id.startsWith("editor.")
    ? "editor"
    : APPLICATION_COMMANDS.has(id as CommandId)
      ? "app"
      : "calendar";
}

export function isApplicable(profile: KeyboardProfile, id: string): boolean {
  return profile === "vim" || getContext(id) !== "editor";
}

export const KEYMAP_COMMAND_IDS: readonly string[] = [...META.keys()];

export function getDefaultSequences(profile: KeyboardProfile, id: string): readonly string[] {
  return (profile === "vim" ? VIM_DEFAULTS : STANDARD_DEFAULTS)[id] ?? [];
}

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

export function parseKeymap(value: unknown): KeymapOverrides {
  const result: KeymapOverrides = {};

  if (typeof value !== "object" || value === null) return result;

  for (const profile of ["standard", "vim"] as const) {
    const source = (value as Record<string, unknown>)[profile];

    if (typeof source !== "object" || source === null) continue;

    const entries: Record<string, readonly string[]> = {};

    for (const [id, sequences] of Object.entries(source)) {
      if (!META.has(id) || !Array.isArray(sequences)) continue;

      entries[id] = [
        ...new Set(
          sequences.filter(
            (sequence): sequence is string =>
              typeof sequence === "string" && isValidSequence(sequence, profile),
          ),
        ),
      ];
    }

    if (Object.keys(entries).length > 0) result[profile] = entries;
  }

  return result;
}

export function getSequences(
  profile: KeyboardProfile,
  overrides: KeymapOverrides,
  id: string,
): readonly string[] {
  const own = overrides[profile]?.[id];
  const defaults = getDefaultSequences(profile, id);

  if (own) return own;
  if (!YIELDING_COMMANDS.has(id)) return defaults;

  const taken = new Set(Object.values(overrides[profile] ?? {}).flat());

  return defaults.filter((sequence) => !taken.has(sequence));
}

export function buildBindings(
  profile: KeyboardProfile,
  overrides: KeymapOverrides,
): CalendarKeyBinding[] {
  const bindings: CalendarKeyBinding[] = [];

  for (const [id, meta] of META) {
    if (!isApplicable(profile, id)) continue;

    const modes: readonly KeyboardMode[] = profile === "vim" ? meta.modes : ["normal"];

    for (const sequence of getSequences(profile, overrides, id)) {
      bindings.push({
        ...meta,
        keys: sequence.split(" "),
        modes,
        countable: profile === "vim" ? meta.countable : false,
        hint: meta.hint && profile === "vim" ? meta.hint : undefined,
        repeatable: profile === "standard" ? meta.countable || meta.repeatable : meta.repeatable,
      });
    }
  }

  return bindings;
}

export function isPrefix(shorter: readonly string[], longer: readonly string[]): boolean {
  return shorter.length <= longer.length && shorter.every((key, index) => key === longer[index]);
}

export function findConflicts(
  profile: KeyboardProfile,
  overrides: KeymapOverrides,
  id: string,
  sequence: string,
): string[] {
  const keys = sequence.split(" ");
  const modes = new Set(META.get(id)?.modes);
  const conflicts = new Set<string>();

  for (const [other, meta] of META) {
    const context = getContext(other);
    const own = getContext(id);

    if (
      other === id ||
      !isApplicable(profile, other) ||
      !meta.modes.some((mode) => modes.has(mode)) ||
      (context !== own && context !== "app" && own !== "app")
    ) {
      continue;
    }

    const clash = getSequences(profile, overrides, other).some((existing) => {
      const existingKeys = existing.split(" ");

      return isPrefix(keys, existingKeys) || isPrefix(existingKeys, keys);
    });

    if (clash) conflicts.add(other);
  }

  return [...conflicts];
}

export function getCommandMeta(id: string): CalendarKeyBinding | undefined {
  return META.get(id);
}
