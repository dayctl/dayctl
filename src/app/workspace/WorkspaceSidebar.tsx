import type { SidebarLayoutController } from "../layouts/useSidebarLayout";
import { CalendarSidebar } from "../../features/calendar/components/CalendarSidebar/CalendarSidebar";
import type { CalendarSidebarProps } from "../../features/calendar/components/CalendarSidebar/CalendarSidebar";
import { WorkspacePane } from "./WorkspacePane";
import { WorkspaceSidebarFooter } from "./WorkspaceSidebarFooter";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { TaskSidebar } from "../../features/tasks/components/TaskSidebar/TaskSidebar";
import type { TasksController } from "../../features/tasks/hooks/useTasksController";
import type { RunCommand, WorkspaceId } from "./workspace.types";
import type { ConflictRepository } from "../../features/accounts/conflictRepository";

interface WorkspaceSidebarProps {
  active: WorkspaceId;
  run: RunCommand;
  tasks: TasksController;
  sidebar: SidebarLayoutController;
  calendar: CalendarSidebarProps;
  disabled: boolean;
  conflictRepository?: ConflictRepository;
}

export function WorkspaceSidebar({
  active,
  run,
  tasks,
  sidebar,
  calendar,
  disabled,
  conflictRepository,
}: WorkspaceSidebarProps) {
  return (
    <>
      {sidebar.panel === "settings" ? (
        <div className="app-sidebar__panel ds-enter" data-enter="forward">
          <WorkspaceSettings sidebar={sidebar} conflictRepository={conflictRepository} />
        </div>
      ) : (
        <div className="app-sidebar__panel relative">
          <WorkspacePane active={active === "calendar"}>
            <CalendarSidebar {...calendar} />
          </WorkspacePane>
          <WorkspacePane active={active === "tasks"}>
            <TaskSidebar
              index={tasks.index}
              view={tasks.view.view}
              store={tasks.store}
              onOpen={tasks.open}
              onDialog={tasks.setListDialog}
              run={run}
              sections={calendar.sections}
              onToggleSection={calendar.onToggleSection}
            />
          </WorkspacePane>
        </div>
      )}

      <WorkspaceSidebarFooter
        active={active}
        run={run}
        panel={sidebar.panel}
        disabled={disabled}
        onChange={sidebar.openPanel}
      />
    </>
  );
}
