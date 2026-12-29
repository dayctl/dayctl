import { CommandLine } from "../commands/commandLine/CommandLine";
import { useTextEntry } from "../keyboard/useTextEntry";
import { usePreferences } from "../preferences/PreferencesProvider";
import type { CalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import type { WorkspaceKeyboard } from "./workspace.types";
import type { WorkspaceCommands } from "./useWorkspaceCommands";
import { WorkspaceStatusBar } from "./WorkspaceStatusBar";

interface WorkspaceScreenStatusbarProps {
  commands: WorkspaceCommands;
  workspace: WorkspaceKeyboard;
  keyboard: CalendarScreenState["keyboard"] | null;
}

export function WorkspaceScreenStatusbar({
  commands: { commandLine, continuations, pending },
  workspace,
  keyboard,
}: WorkspaceScreenStatusbarProps) {
  const { preferences, update } = usePreferences();
  const { vimEnabled } = preferences;
  const textEntry = useTextEntry();
  const entering = textEntry && workspace.mode === "normal" && workspace.context !== "eventEditor";

  return (
    <WorkspaceStatusBar
      vimEnabled={vimEnabled}
      context={workspace.context}
      mode={entering ? "insert" : workspace.mode}
      pending={pending}
      continuations={continuations}
      activity={workspace.activity}
      eventFocus={keyboard?.eventFocusScope ?? false}
      eventActionsWritable={keyboard?.eventActionsWritable}
      commandLine={
        <CommandLine
          definition={commandLine.definition}
          history={commandLine.history}
          label={workspace.context === "tasks" ? "Task command" : "Calendar command"}
          onExecute={commandLine.execute}
          onCancel={commandLine.cancel}
        />
      }
      onToggleVim={() => update({ vimEnabled: !vimEnabled })}
      eventHintsActive={keyboard?.eventHints.active}
      eventHintsPrefix={keyboard?.eventHints.prefix}
    />
  );
}
