import { useMemo } from "react";

import type { Calendar } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { useCalendarSetup } from "../../../calendars/setup/calendarSetupContext";
import { useCalendarSharing } from "../../../calendars/useCalendarSharing";
import { groupCalendars } from "../../../calendars/groupCalendars";
import type { CalendarSidebarActions } from "./calendarSidebarActions.types";
import { CalendarSidebarCalendarGroup } from "./CalendarSidebarCalendarGroup";
import { CalendarSidebarCalendarRow } from "./CalendarSidebarCalendarRow";

interface CalendarSidebarCalendarsProps {
  calendars: readonly Calendar[];
  error: string | null;
  loading: boolean;
  collapsedGroups: readonly string[];
  actions: CalendarSidebarActions;
  onToggleGroup: (id: string) => void;
}

export function CalendarSidebarCalendars({
  calendars,
  error,
  loading,
  collapsedGroups,
  actions,
  onToggleGroup,
}: CalendarSidebarCalendarsProps) {
  const canShare = useCalendarSharing();
  const onExport = useCalendarSetup()?.exportCalendar;
  const accountGroups = useMemo(() => groupCalendars(calendars), [calendars]);
  const deletable =
    calendars.filter((item) => item.source === "local" && isWritableCalendar(item)).length > 1;
  const renderRow = (calendar: Calendar) => (
    <CalendarSidebarCalendarRow
      key={calendar.id}
      calendar={calendar}
      deletable={deletable}
      actions={{ ...actions, canShare, onExport }}
    />
  );

  return (
    <div className="grid gap-2 px-1 pb-3 pt-1">
      {error && (
        <p className="m-0 text-xs text-danger" role="alert">
          {error}
        </p>
      )}

      {!error && loading && (
        <p className="m-0 text-xs text-secondary" role="status">
          Loading calendars…
        </p>
      )}

      {!error && !loading && calendars.length === 0 && (
        <p className="m-0 text-xs text-secondary" role="status">
          No calendars available.
        </p>
      )}

      {accountGroups.map((group) => (
        <CalendarSidebarCalendarGroup
          key={group.id}
          group={group}
          expanded={!collapsedGroups.includes(group.id)}
          onToggle={() => onToggleGroup(group.id)}
        >
          {group.calendars.map(renderRow)}
        </CalendarSidebarCalendarGroup>
      ))}
    </div>
  );
}
