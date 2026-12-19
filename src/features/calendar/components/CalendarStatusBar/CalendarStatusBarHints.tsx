import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { getStandardHints, getStatusBarHints } from "../../../../app/keyboard/shortcutReference";
import type { KeyboardContext, KeyboardMode } from "../../../../app/keyboard/keyboardEngine";

interface CalendarStatusBarHintsProps {
  mode: KeyboardMode;
  context: KeyboardContext;
  eventFocus?: boolean;
  eventHintsActive?: boolean;
  eventActionsWritable?: boolean;
}

export function CalendarStatusBarHints({
  mode,
  context,
  eventFocus = false,
  eventHintsActive = false,
  eventActionsWritable = true,
}: CalendarStatusBarHintsProps) {
  const { profile, bindings } = useKeymap();
  const { shortcutHints } = usePreferences().preferences;
  const hints = eventHintsActive
    ? [
        { keys: "Type", description: "label" },
        { keys: "Esc", description: "Cancel" },
      ]
    : eventFocus && context === "calendar" && mode === "normal"
      ? [
          { keys: "Tab", description: "Next" },
          { keys: "⇧ Tab", description: "Previous" },
          { keys: "↵", description: "Details" },
          ...(eventActionsWritable
            ? [
                { keys: "e", description: "Edit" },
                { keys: "x", description: "Delete" },
              ]
            : []),
          { keys: "y", description: "Copy" },
          { keys: "f", description: "Find" },
          { keys: "Esc", description: "Exit" },
        ]
      : profile === "standard"
        ? context === "calendar"
          ? getStandardHints(bindings)
          : []
        : getStatusBarHints(mode, context);

  if (hints.length === 0 || !shortcutHints) {
    return null;
  }

  return (
    <div className="hidden min-w-0 items-center gap-4 overflow-hidden whitespace-nowrap min-[769px]:flex">
      {hints.map(({ keys, description }) => (
        <span key={keys} className="inline-flex shrink-0 items-center gap-1.5 text-xs">
          <kbd className="font-mono font-medium text-primary">{keys}</kbd>

          <span className="text-secondary">{description}</span>
        </span>
      ))}
    </div>
  );
}
