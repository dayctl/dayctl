import type { RunCommand } from "../../../app/workspace/workspace.types";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import type { CalendarScreenState } from "../hooks/useCalendarScreenState";
import { getViewCommand } from "../utils/calendarViews";
import { CalendarToolbar } from "./CalendarToolbar/CalendarToolbar";

interface CalendarScreenToolbarProps {
  screen: CalendarScreenState;
  sidebar: WorkspaceShell["sidebar"];
  run: RunCommand;
  searchDisabled: boolean;
}

export function CalendarScreenToolbar({
  screen,
  sidebar,
  run,
  searchDisabled,
}: CalendarScreenToolbarProps) {
  const { navigation } = screen;
  const { selectedDate, anchorDate, visibleRange, view } = navigation;

  return (
    <CalendarToolbar
      selectedDate={selectedDate}
      periodDate={visibleRange?.referenceDate ?? anchorDate}
      visibleRange={visibleRange}
      view={view}
      scheduleOpen={screen.scheduleOpen}
      onSelectDate={navigation.setSelectedDate}
      onToggleSchedule={() => screen.setScheduleOpen((open) => !open)}
      onOpenSettings={() => run("settings.open")}
      onOpenSearch={() => run("search.open")}
      searchDisabled={searchDisabled}
      onViewChange={(next) => run(getViewCommand(next))}
      onPrevious={() => run("calendar.previousPeriod")}
      onNext={() => run("calendar.nextPeriod")}
      onToday={() => run("calendar.today")}
      sidebarCollapsed={sidebar.layout.collapsed}
      sidebarToggleDisabled={screen.sidebarBusy}
      onToggleSidebar={() => sidebar.toggle()}
      onCreateEvent={() => run("event.create")}
      createDisabled={screen.manipulating}
      events={screen.visibleStore.events}
    />
  );
}
