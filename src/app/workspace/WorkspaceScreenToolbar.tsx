import { CalendarScreenToolbar } from "../../features/calendar/components/CalendarScreenToolbar";
import type { CalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import { TaskToolbar } from "../../features/tasks/components/TaskToolbar";
import type { TasksController } from "../../features/tasks/hooks/useTasksController";
import type { WorkspaceShell } from "./useWorkspaceShell";

interface WorkspaceScreenToolbarProps {
  shell: WorkspaceShell;
  calendar: CalendarScreenState;
  tasks: TasksController;
  searchDisabled: boolean;
}

export function WorkspaceScreenToolbar({
  shell,
  calendar,
  tasks,
  searchDisabled,
}: WorkspaceScreenToolbarProps) {
  return shell.active === "tasks" ? (
    <TaskToolbar tasks={tasks} shell={shell} searchDisabled={searchDisabled} />
  ) : (
    <CalendarScreenToolbar
      screen={calendar}
      sidebar={shell.sidebar}
      run={shell.run}
      searchDisabled={searchDisabled}
    />
  );
}
