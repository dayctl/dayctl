import { isApplePlatform } from "../../shared/platform";
import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { MAX_COUNT } from "./keyboardEngine";
import type { CommandId } from "../commands/command.types";
import type { KeyBinding, KeyboardContext, KeyboardMode } from "./keyboardEngine";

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

export interface StatusBarHint {
  keys: string;
  description: string;
}

export function getStatusBarHints(
  mode: KeyboardMode,
  context: KeyboardContext = "calendar",
  apple: boolean = isApplePlatform(),
  bindings: readonly KeyBinding[] = KEY_BINDINGS,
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

  return WORKSPACE_HINTS[context === "tasks" ? "tasks" : "calendar"].flatMap(
    ([hintMode, commands, description]) => {
      if (hintMode !== (mode === "visualLine" ? "visual" : mode)) return [];

      const labels = commands.map((command) => {
        const binding = bindings.find(
          (item) => item.command === command && item.modes.includes(mode),
        );
        return binding && (binding.keys[0] === "Escape" ? "Esc" : getBindingLabel(binding));
      });

      return labels.some(Boolean) ? [{ keys: labels.filter(Boolean).join(" "), description }] : [];
    },
  );
}

type WorkspaceHint = readonly [KeyboardMode, readonly CommandId[], string];

const WORKSPACE_HINTS: Readonly<Record<"calendar" | "tasks", readonly WorkspaceHint[]>> = {
  calendar: [
    [
      "normal",
      ["calendar.previousDay", "calendar.nextSlot", "calendar.previousSlot", "calendar.nextDay"],
      "Move",
    ],
    ["normal", ["event.create"], "New"],
    ["normal", ["event.focus"], "Find event"],
    ["normal", ["commandLine.open"], "Command"],
    ["normal", ["help.open"], "Help"],
    [
      "visual",
      ["calendar.previousDay", "calendar.nextSlot", "calendar.previousSlot", "calendar.nextDay"],
      "Extend",
    ],
    ["visual", ["selection.create"], "Create"],
    ["visual", ["event.escape"], "Cancel"],
  ],
  tasks: [
    ["normal", ["tasks.next", "tasks.previous"], "Move"],
    ["normal", ["task.create"], "New"],
    ["normal", ["task.toggle"], "Complete"],
    ["normal", ["task.schedule"], "Schedule"],
    ["normal", ["commandLine.open"], "Command"],
    ["normal", ["help.open"], "Help"],
    ["visual", ["tasks.next", "tasks.previous"], "Extend"],
    ["visual", ["event.escape"], "Cancel"],
    ["insert", ["event.escape"], "Done"],
  ],
};

const STANDARD_HINTS = [
  ["event.create", "New"],
  ["task.create", "New"],
  ["task.toggle", "Complete"],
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
