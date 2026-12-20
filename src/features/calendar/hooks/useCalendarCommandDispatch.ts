import type { Dispatch, SetStateAction } from "react";

import type { CommandId, CommandRegistry } from "../../../app/commands/command.types";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import { useKeyboard } from "../../../app/keyboard/useKeyboard";
import type { KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import type { CommandLineAction } from "../utils/calendarCommandLine";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import type { useCalendarEventHints } from "./useCalendarEventHints";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useOptionalCalendarAccounts } from "../../accounts/hooks/CalendarAccountsProvider";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";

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
  overlay: EventOverlayController;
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
  overlay,
}: CalendarCommandDispatchOptions) {
  const keymap = useKeymap();
  const { update } = usePreferences();
  const accounts = useOptionalCalendarAccounts();

  async function synchronize() {
    for (const account of accounts?.accounts ?? []) await accounts?.synchronize(account.id);
  }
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

    switch (action.type) {
      case "goto":
        return navigation.selectVisibleDate(action.date);
      case "create":
        if (installationLocked || isResizing()) return;
        navigation.selectVisibleDate(action.draft.date);
        return overlay.create(action.draft);
      case "theme":
        return update({ theme: action.theme });
      case "sync":
        return void synchronize();
      case "command":
        return run(action.id);
    }
  }

  return { pending, run, executeCommandLine };
}
