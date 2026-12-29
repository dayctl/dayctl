import type { CalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import { useTaskCommands } from "../../features/tasks/hooks/useTaskCommands";
import type { TasksController } from "../../features/tasks/hooks/useTasksController";
import { getCrossWorkspaceCommands } from "./crossWorkspaceCommands";
import type { WorkspaceShell } from "./useWorkspaceShell";

export function useActiveWorkspace(
  shell: WorkspaceShell,
  calendar: CalendarScreenState,
  tasks: TasksController,
) {
  const keyboards = { calendar: calendar.keyboard.workspace, tasks: useTaskCommands(tasks, shell) };
  const other = shell.active === "calendar" ? "tasks" : "calendar";
  const workspace = keyboards[shell.active];

  return {
    workspace,
    crossCommands: getCrossWorkspaceCommands(
      other,
      keyboards[other].commands,
      !workspace.panelsLocked,
      shell.openWorkspace,
    ),
  };
}
