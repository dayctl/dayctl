import { useRef, useState } from "react";
import { Plus } from "lucide-react";

import type { SidebarLayoutState, SidebarSection } from "../../../../app/layouts/sidebarLayout";
import { Button, IconButton } from "../../../../design-system/components";
import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "../Timeline/Timeline";
import { CalendarSidebarMiniCalendar } from "./CalendarSidebarMiniCalendar";
import { CalendarSidebarSection } from "./CalendarSidebarSection";
import type { Calendar, CalendarUpdate } from "../../../calendars/calendar.types";
import { CalendarSidebarCalendars } from "./CalendarSidebarCalendars";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import { CalendarSidebarCalendarDialog } from "./CalendarSidebarCalendarDialog";
import "./CalendarSidebar.css";

export interface CalendarSidebarProps {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  onShowLaterOccurrences?: () => void;
  /** Every event once loaded, otherwise null. */
  allEvents: readonly CalendarEvent[] | null;
  calendars: readonly Calendar[];
  calendarError: string | null;
  calendarLoading: boolean;
  selectedEventId: string | null;
  createDisabled: boolean;
  newEventHint?: string;
  sections: SidebarLayoutState["sections"];
  onToggleSection: (section: SidebarSection) => void;
  onSelectDate: (date: Date) => void;
  onCreateEvent: () => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onToggleCalendar: (id: string, visible: boolean) => void;
  onCreateCalendar: (name: string, color: string) => Promise<boolean>;
  onUpdateCalendar: (calendar: Calendar, change: CalendarUpdate) => Promise<boolean>;
  onDeleteCalendar: (id: string) => Promise<boolean>;
  collapsedCalendarGroups: readonly string[];
  onToggleCalendarGroup: (id: string) => void;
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
  createDisabled,
  newEventHint,
  sections,
  onToggleSection,
  onSelectDate,
  onCreateEvent,
  onSelectEvent,
  onToggleCalendar,
  onCreateCalendar,
  onUpdateCalendar,
  onDeleteCalendar,
  collapsedCalendarGroups,
  onToggleCalendarGroup,
}: CalendarSidebarProps) {
  const addCalendarButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<
    { mode: "edit" | "delete"; calendar: Calendar } | { mode: "create" } | null
  >(null);
  const selectedCalendar = dialog?.mode === "create" ? null : (dialog?.calendar ?? null);

  return (
    <div ref={sidebar} className="calendar-sidebar">
      <div className="flex min-h-[var(--toolbar-height)] shrink-0 items-center px-3">
        <Button
          variant="accent"
          className="w-full justify-start"
          disabled={createDisabled}
          onClick={onCreateEvent}
        >
          <Plus className="size-icon-md" aria-hidden="true" />

          <span>New event</span>

          {newEventHint && (
            <kbd aria-hidden="true" className="ml-auto font-mono text-xs font-normal opacity-70">
              {newEventHint}
            </kbd>
          )}
        </Button>
      </div>

      <div className="calendar-sidebar__body">
        <CalendarSidebarMiniCalendar
          selectedDate={selectedDate}
          expanded={sections.miniCalendar}
          onToggle={() => onToggleSection("miniCalendar")}
          onSelectDate={onSelectDate}
        />

        <CalendarSidebarSection
          title="Timeline"
          expanded={sections.timeline}
          onToggle={() => onToggleSection("timeline")}
          flexible
        >
          {sections.timeline && (
            <Timeline
              selectedDate={selectedDate}
              events={events}
              onShowLater={onShowLaterOccurrences}
              selectedEventId={selectedEventId}
              onSelectEvent={onSelectEvent}
              showHeading={false}
            />
          )}
        </CalendarSidebarSection>

        <CalendarSidebarSection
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
      </div>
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
