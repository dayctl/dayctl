import { CommandLine } from "../../../app/commands/commandLine/CommandLine";
import { CalendarStatusBar } from "./CalendarStatusBar/CalendarStatusBar";
import type { useCalendarCommands } from "../hooks/useCalendarCommands";

interface CalendarScreenStatusbarProps {
  vimEnabled: boolean;
  keyboard: ReturnType<typeof useCalendarCommands>;
  onToggleVim: () => void;
}

export function CalendarScreenStatusbar({
  vimEnabled,
  keyboard,
  onToggleVim,
}: CalendarScreenStatusbarProps) {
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
          definition={keyboard.commandLine.definition}
          history={keyboard.commandLine.history}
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
