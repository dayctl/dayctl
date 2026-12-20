import { CommandLine } from "../../../app/commands/commandLine/CommandLine";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { Calendar } from "../../calendars/calendar.types";
import { createCalendarCommandLine } from "../utils/calendarCommandLine";
import { CalendarStatusBar } from "./CalendarStatusBar/CalendarStatusBar";
import type { useCalendarCommands } from "../hooks/useCalendarCommands";

interface CalendarScreenStatusbarProps {
  vimEnabled: boolean;
  keyboard: ReturnType<typeof useCalendarCommands>;
  onToggleVim: () => void;
  calendars: readonly Calendar[];
}

export function CalendarScreenStatusbar({
  vimEnabled,
  keyboard,
  onToggleVim,
  calendars,
}: CalendarScreenStatusbarProps) {
  const { eventDuration } = usePreferences().preferences;
  const definition = createCalendarCommandLine({ calendars, duration: eventDuration });

  return (
    <CalendarStatusBar
      vimEnabled={vimEnabled}
      context={keyboard.context}
      mode={keyboard.mode}
      pending={keyboard.pending}
      eventFocus={keyboard.eventFocusScope}
      eventActionsWritable={keyboard.eventActionsWritable}
      commandLine={
        <CommandLine
          definition={definition}
          label="Calendar command"
          onExecute={keyboard.commandLine.execute}
          onCancel={keyboard.commandLine.cancel}
        />
      }
      onToggleVim={onToggleVim}

      eventHintsActive={keyboard.eventHints.active}
      eventHintsPrefix={keyboard.eventHints.prefix}
    />
  );
}
