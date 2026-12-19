import {
  APPLICATION_SHORTCUTS,
  SETTINGS_SEARCH_SHORTCUT,
  formatApplicationShortcut,
} from "./applicationShortcuts";
import { isApplePlatform } from "../../shared/platform";
import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { APPLICATION_COMMANDS } from "./keymap";
import { MAX_COUNT } from "./keyboardEngine";
import type { KeyboardContext, KeyboardMode } from "./keyboardEngine";
import {
  getCalendarCommandLineGroup,
  getEventEditorShortcutGroups,
  getSharedCommandLineGroup,
} from "./shortcutReferenceGroups";

export const MODE_LABELS: Readonly<Record<KeyboardMode, string>> = {
  normal: "NORMAL",
  visual: "VISUAL",
  visualLine: "VISUAL LINE",
  insert: "INSERT",
  command: "COMMAND",
};

const COUNTABLE_MOTIONS = KEY_BINDINGS.filter(
  (binding) => binding.countable && binding.modes.includes("normal"),
).map(getBindingLabel);

export const COUNT_NOTE = `Prefix countable motions (${COUNTABLE_MOTIONS.join(", ")}) with a number. Counts go up to ${MAX_COUNT}.`;

export function getModeHints(
  mode: KeyboardMode,
  bindings: readonly CalendarKeyBinding[] = KEY_BINDINGS,
): string {
  return bindings
    .filter((binding) => binding.hint && binding.modes.includes(mode))
    .map((binding) => (binding.keys[0] === "Escape" ? "Esc" : getBindingLabel(binding)))
    .join(" ");
}

export type ShortcutReferenceContext = "application" | "calendar" | "eventEditor" | "commandLine";

export interface ShortcutReferenceRow {
  keys: string;
  description: string;
  modes: readonly KeyboardMode[];
  command?: string;
}

export interface ShortcutReferenceGroup {
  name: string;
  context: ShortcutReferenceContext;
  rows: ShortcutReferenceRow[];
}

export interface StatusBarHint {
  keys: string;
  description: string;
}

export function getStatusBarHints(
  mode: KeyboardMode,
  context: KeyboardContext = "calendar",
  apple: boolean = isApplePlatform(),
): readonly StatusBarHint[] {
  if (context === "eventEditor") {
    const saveKeys = apple ? "⌘ ↵" : "Ctrl+Enter";

    switch (mode) {
      case "normal":
        return [
          { keys: "h j k l", description: "Move" },
          { keys: "i", description: "Edit" },
          { keys: "a", description: "Append" },
          { keys: ":", description: "Command" },
          { keys: "ga", description: "All day" },
          { keys: "↵", description: "Activate" },
          { keys: saveKeys, description: "Save" },
        ];

      case "insert":
        return [
          { keys: "Esc", description: "Normal" },
          { keys: "Tab", description: "Next field" },
          { keys: saveKeys, description: "Save" },
        ];

      default:
        return [];
    }
  }

  switch (mode) {
    case "normal":
      return [
        { keys: "h j k l", description: "Move" },
        { keys: "a", description: "New" },
        { keys: "f", description: "Find event" },
        { keys: ":", description: "Command" },
        { keys: "?", description: "Help" },
      ];

    case "visual":
    case "visualLine":
      return [
        { keys: "h j k l", description: "Extend" },
        { keys: "a", description: "Create" },
        { keys: "Esc", description: "Cancel" },
      ];

    case "insert":
    case "command":
      return [];
  }
}

const STANDARD_HINTS = [
  ["event.create", "New"],
  ["event.focus", "Find event"],
  ["search.open", "Search"],
  ["help.open", "Help"],
] as const;

export function getStandardHints(bindings: readonly CalendarKeyBinding[]): StatusBarHint[] {
  return STANDARD_HINTS.flatMap(([command, description]) => {
    const binding = bindings.find((item) => item.command === command);

    return binding ? [{ keys: getBindingLabel(binding), description }] : [];
  });
}

export function getShortcutModeLabel(modes: readonly KeyboardMode[]): string | null {
  if (modes.includes("normal")) {
    return null;
  }

  return (
    modes
      .map((mode) => {
        switch (mode) {
          case "visual":
          case "visualLine":
            return "Visual selection";
          case "insert":
            return "Insert mode";
          case "command":
            return "Command mode";
        }
      })
      .filter((label, index, labels) => label !== undefined && labels.indexOf(label) === index)
      .join(" / ") || null
  );
}

export const APPLICATION_GROUP = "Application";

export function getShortcutGroups(
  bindings: readonly CalendarKeyBinding[] = KEY_BINDINGS,
  apple: boolean = isApplePlatform(),
): ShortcutReferenceGroup[] {
  const groups = new Map<string, ShortcutReferenceRow[]>();
  const application = bindings.filter((binding) => APPLICATION_COMMANDS.has(binding.command));

  for (const binding of bindings) {
    if (APPLICATION_COMMANDS.has(binding.command) || binding.command.startsWith("editor."))
      continue;

    const keys = binding.keys[0] === "Escape" ? "Esc" : getBindingLabel(binding);
    const rows = groups.get(binding.group) ?? [];

    rows.push({
      keys,
      description: binding.description,
      modes: binding.modes,
      command: binding.command,
    });
    groups.set(binding.group, rows);
  }

  const calendarGroups: ShortcutReferenceGroup[] = Array.from(groups, ([name, rows]) => ({
    name,
    context: "calendar",
    rows,
  }));

  const applicationGroup: ShortcutReferenceGroup = {
    name: APPLICATION_GROUP,
    context: "application",
    rows: [
      ...(application.length > 0
        ? application.map((binding): ShortcutReferenceRow => ({
            keys: getBindingLabel(binding),
            description: binding.description,
            modes: ["normal", "visual", "visualLine"],
            command: binding.command,
          }))
        : APPLICATION_SHORTCUTS.map((shortcut): ShortcutReferenceRow => ({
            keys: formatApplicationShortcut(shortcut, apple),
            description: shortcut.description,
            modes: ["normal", "visual", "visualLine"],
          }))),
      {
        keys: apple ? "⌘ ↵" : "Ctrl+Enter",
        description: "Confirm dialog or editor",
        modes: ["normal", "visual", "visualLine"],
      },
      {
        keys: SETTINGS_SEARCH_SHORTCUT.key,
        description: SETTINGS_SEARCH_SHORTCUT.description,
        modes: ["normal", "visual", "visualLine"],
      },
    ],
  };

  return [
    applicationGroup,
    ...calendarGroups,
    getCalendarCommandLineGroup(),
    getSharedCommandLineGroup(),
    ...getEventEditorShortcutGroups(
      apple,
      bindings.some((binding) => binding.command.startsWith("editor."))
        ? bindings.filter((binding) => binding.command.startsWith("editor."))
        : undefined,
    ),
  ];
}
