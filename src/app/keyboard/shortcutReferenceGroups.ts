import type { ShortcutReferenceGroup } from "./shortcutReference";
import { EVENT_EDITOR_BINDINGS } from "../../features/events/keyboard/eventEditorBindings";
import { EVENT_EDITOR_EX_COMMANDS } from "../../features/events/keyboard/eventEditorCommandLine";
import { COMMAND_LINE_ENTRIES } from "../../features/calendar/utils/calendarCommandLine";
import { isApplePlatform } from "../../shared/platform";
import { getBindingLabel } from "./keybindings";
import type { KeyBinding } from "./keyboardEngine";

export function getEventEditorShortcutGroups(
  apple: boolean = isApplePlatform(),
  editorBindings: readonly KeyBinding[] = EVENT_EDITOR_BINDINGS,
): ShortcutReferenceGroup[] {
  const saveKeys = apple ? "⌘ ↵" : "Ctrl+Enter";

  return [
    {
      name: "Event editor",
      context: "eventEditor",
      rows: [
        ...editorBindings.map((binding) => ({
          keys: getBindingLabel(binding),
          description: binding.description,
          modes: binding.modes,
          command: binding.command,
        })),
        { keys: "Esc", description: "Return to Normal mode", modes: ["insert"] },
        {
          keys: "Esc",
          description: "Close the editor or return to event details",
          modes: ["normal"],
        },
        { keys: "Tab", description: "Focus next field", modes: ["normal", "insert"] },
        { keys: "Shift+Tab", description: "Focus previous field", modes: ["normal", "insert"] },
        { keys: saveKeys, description: "Save and close event", modes: ["normal", "insert"] },
      ],
    },
    {
      name: "Event editor commands",
      context: "eventEditor",
      rows: EVENT_EDITOR_EX_COMMANDS.map(({ command, description }) => ({
        keys: `:${command}`,
        description,
        modes: ["command"],
      })),
    },
  ];
}

export function getCalendarCommandLineGroup(): ShortcutReferenceGroup {
  return {
    name: "Calendar commands",
    context: "calendar",
    rows: COMMAND_LINE_ENTRIES.map((entry) => ({
      keys: `:${entry.usage}`,
      description: entry.description,
      modes: ["command"],
    })),
  };
}

export function getSharedCommandLineGroup(): ShortcutReferenceGroup {
  return {
    name: "Command line interactions",
    context: "commandLine",
    rows: [
      { keys: "Enter", description: "Run the current command", modes: ["command"] },
      { keys: "↑ ↓", description: "Move through suggestions", modes: ["command"] },
      { keys: "Tab", description: "Complete the selected suggestion", modes: ["command"] },
      { keys: "Esc", description: "Close the command line", modes: ["command"] },
    ],
  };
}
