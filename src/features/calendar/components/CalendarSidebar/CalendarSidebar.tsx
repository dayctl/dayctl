import type { ReactNode } from "react";

import { SidebarSections } from "../../../../app/layouts/SidebarSections";
import type { SidebarSectionsState } from "../../../../app/layouts/SidebarSections";
import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "../Timeline/Timeline";
import { CalendarSidebarMiniCalendar } from "./CalendarSidebarMiniCalendar";
import { SidebarSection } from "../../../../app/layouts/SidebarSection";
import type { SidebarSectionMove } from "../../../../app/layouts/SidebarSection";
import { CalendarSidebarCalendarsSection } from "./CalendarSidebarCalendarsSection";
import type { CalendarSidebarCalendarsSectionProps } from "./CalendarSidebarCalendarsSection";
import { CalendarSidebarTasksSection } from "./CalendarSidebarTasksSection";
import type { TasksController } from "../../../tasks/hooks/useTasksController";
import type { CalendarDragHandler } from "../../utils/calendarGesture.types";
import type { DayActivitySource } from "../../hooks/useBrowsedMonthEvents";
import type { CalendarSectionId } from "../../../../app/preferences/sidebarSections";
import "./CalendarSidebarRows.css";

export interface CalendarSidebarProps
  extends
    Omit<CalendarSidebarCalendarsSectionProps, "move" | "expanded" | "onToggle">,
    SidebarSectionsState {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  onShowLaterOccurrences?: () => void;
  selectedEventId: string | null;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  activitySource?: DayActivitySource;
  tasks?: TasksController;
  onDragTask?: CalendarDragHandler;
}

export function CalendarSidebar({
  selectedDate,
  events,
  onShowLaterOccurrences,
  selectedEventId,
  sections,
  onToggleSection,
  onSelectDate,
  onSelectEvent,
  activitySource,
  tasks,
  onDragTask,
  ...calendars
}: CalendarSidebarProps) {
  const renderSection: Record<CalendarSectionId, (move: SidebarSectionMove) => ReactNode> = {
    miniCalendar: (move) => (
      <CalendarSidebarMiniCalendar
        move={move}
        events={events}
        activitySource={activitySource}
        calendars={calendars.calendars}
        selectedDate={selectedDate}
        expanded={sections.miniCalendar}
        onToggle={() => onToggleSection("miniCalendar")}
        onSelectDate={onSelectDate}
      />
    ),
    timeline: (move) => (
      <SidebarSection
        move={move}
        title="Timeline"
        expanded={sections.timeline}
        onToggle={() => onToggleSection("timeline")}
        flexible
      >
        <Timeline
          selectedDate={selectedDate}
          events={events}
          onShowLater={onShowLaterOccurrences}
          selectedEventId={selectedEventId}
          onSelectEvent={onSelectEvent}
          showHeading={false}
        />
      </SidebarSection>
    ),
    tasks: (move) =>
      tasks && (
        <CalendarSidebarTasksSection
          move={move}
          tasks={tasks}
          onDrag={onDragTask}
          expanded={sections.tasks}
          onToggle={() => onToggleSection("tasks")}
        />
      ),
    calendars: (move) => (
      <CalendarSidebarCalendarsSection
        move={move}
        expanded={sections.calendars}
        onToggle={() => onToggleSection("calendars")}
        {...calendars}
      />
    ),
  };

  return (
    <SidebarSections
      workspace="calendar"
      label="Calendar sidebar"
      sections={sections}
      onToggleSection={onToggleSection}
      renderSection={(id, move) => renderSection[id as CalendarSectionId](move)}
    />
  );
}
