import { useState } from "react";

import { CalendarColorProvider } from "../../features/calendars/CalendarColorProvider";
import type { CalendarRepository } from "../../features/calendars/calendarRepository";
import { createMemoryCalendarRepository } from "../../features/calendars/memoryCalendarRepository";
import type { ConflictRepository } from "../../features/accounts/conflictRepository";
import { CalendarEventOverlay } from "../../features/calendar/components/CalendarEventOverlay/CalendarEventOverlay";
import { CalendarSidebarDialogs } from "../../features/calendar/components/CalendarSidebar/CalendarSidebarDialogs";
import type { CalendarSidebarDialogState } from "../../features/calendar/components/CalendarSidebar/CalendarSidebarDialogs";
import { CalendarWorkspace } from "../../features/calendar/components/CalendarWorkspace/CalendarWorkspace";
import { CalendarVisibleHoursProvider } from "../../features/calendar/context/calendarVisibleHoursContext";
import { useCalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import { getCalendarSidebarProps } from "../../features/calendar/utils/calendarSidebarProps";
import type { EventRepository } from "../../features/events/repositories/eventRepository";
import { TaskDialogs } from "../../features/tasks/components/TaskDialogs/TaskDialogs";
import { TaskNotices } from "../../features/tasks/components/TaskNotices";
import { TasksWorkspace } from "../../features/tasks/components/TasksWorkspace";
import { useTaskListColors } from "../../features/tasks/hooks/useTaskListColors";
import { useTasksController } from "../../features/tasks/hooks/useTasksController";
import { createMemoryTaskRepository } from "../../features/tasks/memoryTaskRepository";
import { createTaskStore } from "../../features/tasks/store/taskStore";
import type { TaskStore } from "../../features/tasks/store/taskStore";
import { CommandOutputDialog } from "../commands/CommandOutputDialog";
import { AppShell } from "../layouts/AppShell";
import { useLayoutPresetSidebar } from "../layouts/useLayoutPresetSidebar";
import { usePanelFocusRestore } from "../layouts/usePanelFocusRestore";
import { usePreferences } from "../preferences/PreferencesProvider";
import { SearchDialog } from "../search/components/SearchDialog/SearchDialog";
import { isStatusbarActive } from "./statusbarActivity";
import { useActiveWorkspace } from "./useActiveWorkspace";
import { useWorkspaceApplicationCommands } from "./useWorkspaceApplicationCommands";
import { useWorkspaceCommands } from "./useWorkspaceCommands";
import { useWorkspaceSearch } from "./useWorkspaceSearch";
import { useWorkspaceShell } from "./useWorkspaceShell";
import { useWorkspaceUpdateSafety } from "./useWorkspaceUpdateSafety";
import { WorkspaceMobileNavigation } from "./WorkspaceMobileNavigation";
import { WorkspacePane } from "./WorkspacePane";
import { WorkspaceScreenStatusbar } from "./WorkspaceScreenStatusbar";
import { WorkspaceScreenToolbar } from "./WorkspaceScreenToolbar";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { WorkspaceSidebar } from "./WorkspaceSidebar";

const defaultTaskStore = createTaskStore(createMemoryTaskRepository());
const defaultCalendarRepository = createMemoryCalendarRepository();

interface WorkspaceScreenProps {
  repository: EventRepository;
  calendarRepository?: CalendarRepository;
  conflictRepository?: ConflictRepository;
  taskStore?: TaskStore;
}

export function WorkspaceScreen(props: WorkspaceScreenProps) {
  return (
    <CalendarVisibleHoursProvider>
      <WorkspaceScreenContent {...props} />
    </CalendarVisibleHoursProvider>
  );
}

function WorkspaceScreenContent({
  repository,
  calendarRepository = defaultCalendarRepository,
  conflictRepository,
  taskStore = defaultTaskStore,
}: WorkspaceScreenProps) {
  const { layoutPreset, showStatusBar, showToolbar, sidebarPosition, vimEnabled } =
    usePreferences().preferences;
  const [dialog, setDialog] = useState<CalendarSidebarDialogState | null>(null);
  const shell = useWorkspaceShell();
  const { compact, sidebar, run } = shell;
  const tasks = useTasksController(taskStore, shell);
  const calendar = useCalendarScreenState(repository, calendarRepository, shell, tasks);
  const { calendars, library, overlay, keyboard, reschedule, sidebarBusy } = calendar;
  const inCalendar = shell.active === "calendar";
  const { workspace, crossCommands } = useActiveWorkspace(shell, calendar, tasks);
  const application = useWorkspaceApplicationCommands({
    calendars,
    installationLocked: shell.installationLocked,
    openShortcuts: () => sidebar.openPanel("settings", "keyboard"),
    openNextEvent: calendar.openNextEvent,
  });
  const commands = useWorkspaceCommands({
    shell,
    workspace,
    crossCommands,
    applicationCommands: application.commands,
    showOutput: application.showOutput,
  });
  const search = useWorkspaceSearch(shell, commands, calendar);
  const statusbarActive = isStatusbarActive(
    vimEnabled,
    workspace,
    commands.pending,
    inCalendar && (keyboard.eventFocusScope || keyboard.eventHints.active),
  );

  useLayoutPresetSidebar(layoutPreset, sidebar, compact);
  usePanelFocusRestore(sidebar.panel);
  useWorkspaceUpdateSafety(calendar, tasks);

  return (
    <CalendarColorProvider calendars={calendars.calendars} extraColors={useTaskListColors(tasks)}>
      <CalendarEventOverlay
        overlay={overlay}
        store={calendar.store}
        compact={compact}
        onSelectDate={calendar.navigation.selectVisibleDate}
        onRequestDelete={() => run("event.delete")}
        calendars={calendars.calendars}
        invitations={repository.invitations}
        tasks={tasks}
        taskItems={calendar.taskItems}
      >
        <AppShell
          sidebarLayout={sidebar}
          sidebarWorkspace={sidebar.panel === "settings"}
          sidebarResizeDisabled={calendar.manipulating || Boolean(reschedule.scopePrompt)}
          sidebarToggleDisabled={sidebarBusy}
          sidebarToggleHint={commands.keymap.hint("sidebar.toggle")}
          sidebarPosition={sidebarPosition}
          sidebar={
            compact ? undefined : (
              <WorkspaceSidebar
                active={shell.active}
                run={run}
                tasks={tasks}
                sidebar={sidebar}
                conflictRepository={conflictRepository}
                disabled={sidebarBusy}
                calendar={getCalendarSidebarProps({
                  screen: calendar,
                  sidebar,
                  repository,
                  canShare: calendarRepository.access !== undefined,
                  onOpenDialog: setDialog,
                })}
              />
            )
          }
          page={
            compact && sidebar.panel === "settings" ? (
              <WorkspaceSettings sidebar={sidebar} conflictRepository={conflictRepository} />
            ) : undefined
          }
          toolbar={
            showToolbar ? (
              <WorkspaceScreenToolbar
                shell={shell}
                calendar={calendar}
                tasks={tasks}
                searchDisabled={commands.searchBlocked}
              />
            ) : undefined
          }
          mobileNavigation={
            compact ? <WorkspaceMobileNavigation active={shell.active} run={run} /> : undefined
          }
          statusbarActive={statusbarActive}
          statusbar={
            showStatusBar || statusbarActive ? (
              <WorkspaceScreenStatusbar
                commands={commands}
                workspace={workspace}
                keyboard={inCalendar ? keyboard : null}
              />
            ) : undefined
          }
        >
          <WorkspacePane active={inCalendar} eager>
            <CalendarWorkspace
              {...calendar}
              store={calendar.visibleStore}
              compact={compact}
              onScheduleOpenChange={calendar.setScheduleOpen}
            />
          </WorkspacePane>
          <WorkspacePane active={!inCalendar}>
            <TasksWorkspace tasks={tasks} calendar={calendar} />
          </WorkspacePane>
        </AppShell>
        {dialog && (
          <CalendarSidebarDialogs
            state={dialog}
            events={library.loaded && !library.loading ? library.events : null}
            controller={calendars}
            access={calendarRepository.access}
            onClose={() => setDialog(null)}
          />
        )}
        <TaskDialogs tasks={tasks} />
        <TaskNotices tasks={tasks} />
        <SearchDialog {...search} />
        <CommandOutputDialog output={application.output} onClose={application.closeOutput} />
      </CalendarEventOverlay>
    </CalendarColorProvider>
  );
}
