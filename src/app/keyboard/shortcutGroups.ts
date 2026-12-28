import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import {
  APPLICATION_SHORTCUTS,
  formatApplicationShortcut,
  SETTINGS_SEARCH_SHORTCUT,
} from "./applicationShortcuts";
import { isApplePlatform } from "../../shared/platform";
import type { KeyboardMode } from "./keyboardEngine";
import { APPLICATION_COMMANDS } from "./keymap";

import {
  getCalendarCommandLineGroup,
  getSharedCommandLineGroup,
  getEventEditorShortcutGroups,
} from "./shortcutReferenceGroups";

type ShortcutReferenceContext = "application" | "calendar" | "eventEditor" | "commandLine";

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

const APPLICATION_GROUP = "Application";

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
