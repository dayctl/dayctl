import type { CommandId } from "../commands/command.types";
export { formatSequence } from "./sequenceFormat";
import { META, STANDARD_DEFAULTS, VIM_DEFAULTS } from "./keymapDefaults";
import { CALENDAR_TASK_BINDINGS } from "./taskBindings";
import type { CalendarKeyBinding } from "./keybindings";
import type { KeyboardMode } from "./keyboardEngine";
import { isValidSequence } from "./keymapSequences";

export type KeyboardProfile = "standard" | "vim";

export type KeymapOverrides = Partial<Record<KeyboardProfile, Record<string, readonly string[]>>>;

export const APPLICATION_COMMANDS: ReadonlySet<CommandId> = new Set([
  "settings.open",
  "search.open",
  "palette.open",
  "calendar.open",
  "tasks.open",
  "task.capture",
  "scale.increase",
  "scale.decrease",
  "scale.reset",
]);

const SHARED_COMMANDS: ReadonlySet<string> = new Set([
  "sidebar.toggle",
  "commandLine.open",
  "help.open",
  "event.escape",
  "task.toggle",
  "task.plan",
  "workspace.next",
]);

const CALENDAR_TASK_COMMANDS: ReadonlySet<string> = new Set(
  CALENDAR_TASK_BINDINGS.map(({ command }) => command),
);

const YIELDING_COMMANDS: ReadonlySet<string> = new Set([
  "search.open",
  "palette.open",
  "commandLine.open",
]);

export type KeymapContext = "app" | "shared" | "editor" | "calendar" | "tasks";

const TASK_COMMAND = /^tasks?\./;
const YIELDS_TO_USER = /^(?:tasks?\.|calendar\.region\.|scale\.|workspace\.next$)/;

export function getKeymapContext(id: string): KeymapContext {
  if (id.startsWith("editor.")) return "editor";
  if (APPLICATION_COMMANDS.has(id as CommandId)) return "app";
  if (SHARED_COMMANDS.has(id)) return "shared";

  return TASK_COMMAND.test(id) && !CALENDAR_TASK_COMMANDS.has(id) ? "tasks" : "calendar";
}

function canClash(first: KeymapContext, second: KeymapContext): boolean {
  if (first === second || first === "app" || second === "app") return true;

  return (first === "shared" || second === "shared") && first !== "editor" && second !== "editor";
}

export function yieldsToUser(id: string): boolean {
  return YIELDS_TO_USER.test(id);
}

export function isApplicable(profile: KeyboardProfile, id: string): boolean {
  return profile === "vim" || getKeymapContext(id) !== "editor";
}

export const KEYMAP_COMMAND_IDS: readonly string[] = [...META.keys()];

export function getDefaultSequences(profile: KeyboardProfile, id: string): readonly string[] {
  return (profile === "vim" ? VIM_DEFAULTS : STANDARD_DEFAULTS)[id] ?? [];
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
  if (yieldsToUser(id)) {
    const context = getKeymapContext(id);
    const taken = Object.entries(overrides[profile] ?? {})
      .filter(([other]) => canClash(context, getKeymapContext(other)))
      .flatMap(([, sequences]) => sequences.map((sequence) => sequence.split(" ")));

    return defaults.filter((sequence) => !clashes(sequence.split(" "), taken));
  }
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

export function clashes(keys: readonly string[], others: readonly (readonly string[])[]): boolean {
  return others.some((other) => isPrefix(keys, other) || isPrefix(other, keys));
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
    if (
      other === id ||
      !isApplicable(profile, other) ||
      !meta.modes.some((mode) => modes.has(mode)) ||
      !canClash(getKeymapContext(other), getKeymapContext(id))
    ) {
      continue;
    }

    const clash = clashes(
      keys,
      getSequences(profile, overrides, other).map((existing) => existing.split(" ")),
    );

    if (clash) conflicts.add(other);
  }

  return [...conflicts];
}

export function getCommandMeta(id: string): CalendarKeyBinding | undefined {
  return META.get(id);
}
