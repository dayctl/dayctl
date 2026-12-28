import { isApplePlatform } from "../../shared/platform";
import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { MAX_COUNT } from "./keyboardEngine";
import type { KeyboardContext, KeyboardMode } from "./keyboardEngine";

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
