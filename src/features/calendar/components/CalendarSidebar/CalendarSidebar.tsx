import { Fragment, useRef } from "react";
import type { ReactNode } from "react";

import type { SidebarLayoutState, SidebarSection } from "../../../../app/layouts/sidebarLayout";
import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "../Timeline/Timeline";
import { CalendarSidebarMiniCalendar } from "./CalendarSidebarMiniCalendar";
import { CalendarSidebarSection } from "./CalendarSidebarSection";
import type { CalendarSidebarSectionMove } from "./CalendarSidebarSection";
import { CalendarSidebarCalendarsSection } from "./CalendarSidebarCalendarsSection";
import type { CalendarSidebarCalendarsSectionProps } from "./CalendarSidebarCalendarsSection";
import type { DayActivitySource } from "../../hooks/useBrowsedMonthEvents";
import type { SidebarSectionId } from "../../../../app/preferences/sidebarSections";
import { useCalendarSidebarSections } from "./useCalendarSidebarSections";
import type { OpenSidebarMenu } from "./CalendarSidebarMenu";
import "./CalendarSidebar.css";
import "./CalendarSidebarRows.css";

export interface CalendarSidebarProps extends Omit<
  CalendarSidebarCalendarsSectionProps,
  "move" | "expanded" | "onToggle"
> {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  onShowLaterOccurrences?: () => void;
  selectedEventId: string | null;
  sections: SidebarLayoutState["sections"];
  onToggleSection: (section: SidebarSection) => void;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  activitySource?: DayActivitySource;
  onOpenMenu?: OpenSidebarMenu;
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
  onOpenMenu,
  ...calendars
}: CalendarSidebarProps) {
  const body = useRef<HTMLDivElement>(null);
  const { visibleSections, moveSection, announcement } = useCalendarSidebarSections(body);

  const renderSection: Record<SidebarSectionId, (move: CalendarSidebarSectionMove) => ReactNode> = {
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
      <CalendarSidebarSection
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
      </CalendarSidebarSection>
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
    <div className="calendar-sidebar">
      <div ref={body} className="calendar-sidebar__body">
        {visibleSections.map((section, index) => (
          <Fragment key={section.id}>
            {renderSection[section.id]({
              id: section.id,
              index,
              to: moveSection,
              menu: onOpenMenu && ((origin) => onOpenMenu(origin, section.id)),
            })}
          </Fragment>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
