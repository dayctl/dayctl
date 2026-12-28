import { Plus } from "lucide-react";

import { IconButton } from "../../../../design-system/components";
import type { Calendar, CalendarUpdate } from "../../../calendars/calendar.types";
import { useCalendarSetup } from "../../../calendars/setup/calendarSetupContext";
import { CalendarSidebarCalendars } from "./CalendarSidebarCalendars";
import type { CalendarSidebarDialogState } from "./CalendarSidebarDialogs";
import { CalendarSidebarSection } from "./CalendarSidebarSection";
import type { CalendarSidebarSectionMove } from "./CalendarSidebarSection";

export interface CalendarSidebarCalendarsSectionProps {
  move: CalendarSidebarSectionMove;
  expanded: boolean;
  onToggle: () => void;
  calendars: readonly Calendar[];
  calendarError: string | null;
  calendarLoading: boolean;
  onToggleCalendar: (id: string, visible: boolean) => void;
  canShare?: boolean;
  onOpenDialog: (dialog: CalendarSidebarDialogState) => void;
  onUpdateCalendar: (calendar: Calendar, change: CalendarUpdate) => Promise<boolean>;
  collapsedCalendarGroups: readonly string[];
  onToggleCalendarGroup: (id: string) => void;
}

export function CalendarSidebarCalendarsSection({
  move,
  expanded,
  onToggle,
  calendars,
  calendarError,
  calendarLoading,
  onToggleCalendar,
  canShare = false,
  onOpenDialog,
  onUpdateCalendar,
  collapsedCalendarGroups,
  onToggleCalendarGroup,
}: CalendarSidebarCalendarsSectionProps) {
  const setup = useCalendarSetup();

  return (
    <CalendarSidebarSection
      move={move}
      title="Calendars"
      expanded={expanded}
      onToggle={onToggle}
      actions={
        setup && (
          <IconButton
            icon={Plus}
            data-add-calendar
            size="compact"
            aria-label="Add calendar"
            title="Add calendar"
            onClick={(event) => {
              event.currentTarget.focus();
              setup.open();
            }}
          />
        )
      }
    >
      <CalendarSidebarCalendars
        calendars={calendars}
        error={calendarError}
        loading={calendarLoading}
        collapsedGroups={collapsedCalendarGroups}
        onToggleGroup={onToggleCalendarGroup}
        actions={{
          onToggleCalendar,
          onEditCalendar: (calendar) => onOpenDialog({ mode: "edit", calendar }),
          onDeleteCalendar: (calendar) => onOpenDialog({ mode: "delete", calendar }),
          onSetDefault: (calendar) =>
            void onUpdateCalendar(calendar, { id: calendar.id, isDefault: true }),
          onShare: canShare ? (calendar) => onOpenDialog({ mode: "share", calendar }) : undefined,
          onDiscard: (calendar) => onOpenDialog({ mode: "discard", calendar }),
        }}
      />
    </CalendarSidebarSection>
  );
}
