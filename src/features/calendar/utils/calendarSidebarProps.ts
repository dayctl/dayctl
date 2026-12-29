import type { SidebarLayoutController } from "../../../app/layouts/useSidebarLayout";
import type { EventRepository } from "../../events/repositories/eventRepository";
import type { CalendarSidebarProps } from "../components/CalendarSidebar/CalendarSidebar";
import type { CalendarScreenState } from "../hooks/useCalendarScreenState";

interface CalendarSidebarSource {
  screen: CalendarScreenState;
  sidebar: SidebarLayoutController;
  repository: EventRepository;
  canShare: boolean;
  onOpenDialog: CalendarSidebarProps["onOpenDialog"];
}

export function getCalendarSidebarProps({
  screen,
  sidebar,
  repository,
  canShare,
  onOpenDialog,
}: CalendarSidebarSource): CalendarSidebarProps {
  const { store, navigation, calendars } = screen;

  return {
    activitySource: { repository, revision: store.revision },
    selectedDate: navigation.selectedDate,
    events: screen.timelineEvents,
    onShowLaterOccurrences: screen.onShowLaterOccurrences,
    calendars: calendars.calendars,
    calendarError: calendars.error,
    calendarLoading: calendars.loading,
    selectedEventId: screen.keyboard.selectedEventId,
    sections: sidebar.layout.sections,
    collapsedCalendarGroups: sidebar.layout.collapsedCalendarGroups,
    onToggleSection: sidebar.toggleSection,
    onToggleCalendarGroup: sidebar.toggleCalendarGroup,
    onSelectDate: navigation.setSelectedDate,
    onSelectEvent: screen.actions.showTimelineEvent,
    onToggleCalendar: (id, visible) => void calendars.update({ id, visible }),
    calendarGroups: calendars.groups,
    calendarGroupActions: calendars.groupActions,
    canShare,
    tasks: screen.tasks,
    onDragTask: screen.onDragTask,
    onOpenDialog,
    onUpdateCalendar: calendars.save,
  };
}
