import type { useCalendarScreenState } from "../hooks/useCalendarScreenState";
import { getViewCommand } from "../utils/calendarViews";
import { CalendarToolbar } from "./CalendarToolbar/CalendarToolbar";

export function CalendarScreenToolbar({
  screen,
}: {
  screen: ReturnType<typeof useCalendarScreenState>;
}) {
  const { navigation, sidebar, run } = screen;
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
      searchDisabled={screen.searchBlocked}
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
