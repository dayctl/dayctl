import { useKeymap } from "../keyboard/useKeymap";
import { usePreferences } from "../preferences/PreferencesProvider";
import { getStandardHints, getStatusBarHints } from "../keyboard/shortcutReference";
import type { StatusBarHint } from "../keyboard/shortcutReference";
import type { KeyboardContext, KeyboardMode } from "../keyboard/keyboardEngine";

interface WorkspaceStatusBarHintsProps {
  mode: KeyboardMode;
  context: KeyboardContext;
  eventFocus?: boolean;
  eventHintsActive?: boolean;
  eventActionsWritable?: boolean;
  activityHints?: readonly StatusBarHint[];
  continuations?: readonly StatusBarHint[];
}

export function WorkspaceStatusBarHints({
  mode,
  context,
  eventFocus = false,
  eventHintsActive = false,
  eventActionsWritable = true,
  activityHints,
  continuations = [],
}: WorkspaceStatusBarHintsProps) {
  const { profile, calendar, tasks } = useKeymap();
  const { shortcutHints } = usePreferences().preferences;
  const hints = continuations.length
    ? continuations
    : activityHints
      ? activityHints
      : eventHintsActive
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
            ? context === "eventEditor"
              ? []
              : getStandardHints(context === "tasks" ? tasks : calendar)
            : getStatusBarHints(mode, context, undefined, context === "tasks" ? tasks : calendar);

  if (hints.length === 0 || (!shortcutHints && !continuations.length)) {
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
