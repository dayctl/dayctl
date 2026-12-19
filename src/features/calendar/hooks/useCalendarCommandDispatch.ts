import type { Dispatch, SetStateAction } from "react";

import type { CommandId, CommandRegistry } from "../../../app/commands/command.types";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import { useKeyboard } from "../../../app/keyboard/useKeyboard";
import type { KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import type { CommandLineAction } from "../utils/calendarCommandLine";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import type { useCalendarEventHints } from "./useCalendarEventHints";

interface CalendarCommandDispatchOptions {
  commands: CommandRegistry;
  editing: boolean;
  manipulating: boolean;
  installationLocked: boolean;
  searchOpen: boolean;
  isResizing: () => boolean;
  mode: KeyboardMode;
  eventHints: ReturnType<typeof useCalendarEventHints>;
  setCommandLineOpen: Dispatch<SetStateAction<boolean>>;
  navigation: ReturnType<typeof useCalendarNavigation>;
}

export function useCalendarCommandDispatch({
  commands,
  editing,
  manipulating,
  installationLocked,
  searchOpen,
  isResizing,
  mode,
  eventHints,
  setCommandLineOpen,
  navigation,
}: CalendarCommandDispatchOptions) {
  const keymap = useKeymap();
  const { pending } = useKeyboard({
    commands,
    bindings: keymap.calendar,
    scoped: keymap.profile === "standard",
    enabled: !editing && !manipulating && !installationLocked && !searchOpen,
    mode,
    isBlocked: isResizing,
    interceptKeyDown: eventHints.handleKeyDown,
  });

  function run(id: CommandId) {
    if (installationLocked || isResizing()) return;

    if (eventHints.active) {
      eventHints.cancel();
      if (id === "event.escape") return;
    }

    const command = commands[id];
    if (command && command.enabled !== false) command.execute();
  }

  function executeCommandLine(action: CommandLineAction) {
    eventHints.cancel();
    setCommandLineOpen(false);

    if (action.type === "goto") {
      navigation.selectVisibleDate(action.date);
    } else {
      run(action.id);
    }
  }

  return { pending, run, executeCommandLine };
}
