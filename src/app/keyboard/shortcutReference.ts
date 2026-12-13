import {
  APPLICATION_SHORTCUTS,
  SETTINGS_SEARCH_SHORTCUT,
  formatApplicationShortcut,
  isApplePlatform,
} from "./applicationShortcuts";
import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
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

  for (const binding of bindings) {
    const rows = groups.get(binding.group) ?? [];

    rows.push({
      keys: binding.keys[0] === "Escape" ? "Esc" : getBindingLabel(binding),
      description: binding.description,
      modes: binding.modes,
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
      ...APPLICATION_SHORTCUTS.map((shortcut): ShortcutReferenceRow => ({
        keys: formatApplicationShortcut(shortcut, apple),
        description: shortcut.description,
        modes: ["normal", "visual", "visualLine"],
      })),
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
    ...getEventEditorShortcutGroups(apple),
  ];
}
