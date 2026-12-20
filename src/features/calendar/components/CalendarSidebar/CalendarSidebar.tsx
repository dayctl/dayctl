import { Fragment, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Plus } from "lucide-react";

import type { SidebarLayoutState, SidebarSection } from "../../../../app/layouts/sidebarLayout";
import { IconButton } from "../../../../design-system/components";
import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "../Timeline/Timeline";
import { CalendarSidebarMiniCalendar } from "./CalendarSidebarMiniCalendar";
import { CalendarSidebarSection } from "./CalendarSidebarSection";
import type { CalendarSidebarSectionMove } from "./CalendarSidebarSection";
import type { Calendar, CalendarUpdate } from "../../../calendars/calendar.types";
import { CalendarSidebarCalendars } from "./CalendarSidebarCalendars";
import type { DayActivitySource } from "../../hooks/useBrowsedMonthEvents";
import type { SidebarSectionId } from "../../../../app/preferences/sidebarSections";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import { CalendarSidebarCalendarDialog } from "./CalendarSidebarCalendarDialog";
import { useCalendarSidebarSections } from "./useCalendarSidebarSections";
import type { OpenSidebarMenu } from "./CalendarSidebarMenu";
import "./CalendarSidebar.css";

export interface CalendarSidebarProps {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  onShowLaterOccurrences?: () => void;
  allEvents: readonly CalendarEvent[] | null;
  calendars: readonly Calendar[];
  calendarError: string | null;
  calendarLoading: boolean;
  selectedEventId: string | null;
  sections: SidebarLayoutState["sections"];
  onToggleSection: (section: SidebarSection) => void;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onToggleCalendar: (id: string, visible: boolean) => void;
  onCreateCalendar: (name: string, color: string) => Promise<boolean>;
  onUpdateCalendar: (calendar: Calendar, change: CalendarUpdate) => Promise<boolean>;
  onDeleteCalendar: (id: string) => Promise<boolean>;
  collapsedCalendarGroups: readonly string[];
  onToggleCalendarGroup: (id: string) => void;
  activitySource?: DayActivitySource;
  onOpenMenu?: OpenSidebarMenu;
}

export function CalendarSidebar({
  selectedDate,
  events,
  onShowLaterOccurrences,
  allEvents,
  calendars,
  calendarError,
  calendarLoading,
  selectedEventId,
  sections,
  onToggleSection,
  onSelectDate,
  onSelectEvent,
  onToggleCalendar,
  onCreateCalendar,
  onUpdateCalendar,
  onDeleteCalendar,
  collapsedCalendarGroups,
  onToggleCalendarGroup,
  activitySource,
  onOpenMenu,
}: CalendarSidebarProps) {
  const addCalendarButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<
    { mode: "edit" | "delete"; calendar: Calendar } | { mode: "create" } | null
  >(null);
  const selectedCalendar = dialog?.mode === "create" ? null : (dialog?.calendar ?? null);
  const body = useRef<HTMLDivElement>(null);
  const { visibleSections, moveSection, announcement } = useCalendarSidebarSections(body);

  const renderSection: Record<SidebarSectionId, (move: CalendarSidebarSectionMove) => ReactNode> = {
    miniCalendar: (move) => (
      <CalendarSidebarMiniCalendar
        move={move}
        events={events}
        activitySource={activitySource}
        calendars={calendars}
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
      <CalendarSidebarSection
        move={move}
        title="Calendars"
        expanded={sections.calendars}
        onToggle={() => onToggleSection("calendars")}
        actions={
          <IconButton
            icon={Plus}
            ref={addCalendarButton}
            size="compact"
            aria-label="Add local calendar"
            onClick={() => setDialog({ mode: "create" })}
          />
        }
      >
        <CalendarSidebarCalendars
          calendars={calendars}
          error={calendarError}
          loading={calendarLoading}
          collapsedGroups={collapsedCalendarGroups}
          onToggleGroup={onToggleCalendarGroup}
          onToggleCalendar={onToggleCalendar}
          onEditCalendar={(calendar) => setDialog({ mode: "edit", calendar })}
          onDeleteCalendar={(calendar) => setDialog({ mode: "delete", calendar })}
          onSetDefault={(calendar) =>
            void onUpdateCalendar(calendar, { id: calendar.id, isDefault: true })
          }
        />
      </CalendarSidebarSection>
    ),
  };
  return (
    <div ref={sidebar} className="calendar-sidebar">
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
      <CalendarSidebarCalendarDialog
        key={`${dialog?.mode ?? "closed"}-${selectedCalendar?.id ?? "new"}`}
        calendar={selectedCalendar}
        deleting={dialog?.mode === "delete"}
        open={dialog !== null}
        eventCount={
          selectedCalendar && allEvents
            ? allEvents.filter((event) => event.calendarId === selectedCalendar.id).length
            : null
        }
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onSave={(name, color) => {
          if (dialog?.mode === "create") return onCreateCalendar(name, color);
          if (!selectedCalendar) return Promise.resolve(false);
          return onUpdateCalendar(selectedCalendar, {
            id: selectedCalendar.id,
            color,
            ...(canRenameCalendar(selectedCalendar) && name !== selectedCalendar.name
              ? { name }
              : {}),
          });
        }}
        onDelete={() =>
          selectedCalendar ? onDeleteCalendar(selectedCalendar.id) : Promise.resolve(false)
        }
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const origin = selectedCalendar
            ? sidebar.current?.querySelector<HTMLElement>(
                `[data-calendar-id="${selectedCalendar.id}"] .calendar-sidebar__calendar-actions`,
              )
            : null;
          (origin ?? addCalendarButton.current)?.focus();
        }}
      />
    </div>
  );
}
