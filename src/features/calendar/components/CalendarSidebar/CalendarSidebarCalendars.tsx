import { useMemo, useRef } from "react";

import type { Calendar, UserCalendarGroup } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { useCalendarSetup } from "../../../calendars/setup/calendarSetupContext";
import { useSortable } from "../../../../shared/interactions/useSortable";
import { useCalendarSharing } from "../../../calendars/useCalendarSharing";
import { groupCalendars } from "../../../calendars/groupCalendars";
import type { CalendarSidebarActions } from "./calendarSidebarActions.types";
import { CalendarSidebarCalendarGroup } from "./CalendarSidebarCalendarGroup";
import { CalendarSidebarCalendarRow } from "./CalendarSidebarCalendarRow";
import { CalendarSidebarUserGroup } from "./CalendarSidebarUserGroup";
import { useCalendarArrangement } from "./useCalendarArrangement";

interface CalendarSidebarCalendarsProps {
  calendars: readonly Calendar[];
  error: string | null;
  loading: boolean;
  collapsedGroups: readonly string[];
  actions: CalendarSidebarActions;
  onToggleGroup: (id: string) => void;
  onRenameGroup: (group: UserCalendarGroup) => void;
  onDeleteGroup: (group: UserCalendarGroup) => void;
}

export function CalendarSidebarCalendars({
  calendars,
  error,
  loading,
  collapsedGroups,
  actions,
  onToggleGroup,
  onRenameGroup,
  onDeleteGroup,
}: CalendarSidebarCalendarsProps) {
  const canShare = useCalendarSharing();
  const onExport = useCalendarSetup()?.exportCalendar;
  const canManage = useCalendarSharing("manageAccess");
  const { groups: userGroups = [], groupActions, onShareGroup } = actions;
  const list = useRef<HTMLDivElement>(null);
  const groupList = useRef<HTMLDivElement>(null);
  const { announcement, onMove, canMove, moveGroup } = useCalendarArrangement(
    list,
    calendars,
    userGroups,
    groupActions,
  );
  useSortable(groupList, moveGroup);
  const accountGroups = useMemo(
    () =>
      groupCalendars(
        calendars.filter(({ groupId }) => !userGroups.some((group) => group.id === groupId)),
      ),
    [calendars, userGroups],
  );
  const deletable =
    calendars.filter((item) => item.source === "local" && isWritableCalendar(item)).length > 1;
  const renderRow = (calendar: Calendar) => (
    <CalendarSidebarCalendarRow
      key={calendar.id}
      calendar={calendar}
      deletable={deletable}
      actions={{ ...actions, canShare, onExport, onMove, canMove }}
    />
  );

  return (
    <div ref={list} className="grid gap-2 px-1 pb-3 pt-1">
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

      <div ref={groupList} className="relative grid gap-2 empty:hidden">
        {groupActions &&
          userGroups.map((group) => {
            const members = calendars.filter(({ groupId }) => groupId === group.id);
            const shareable = members.filter(canManage);

            return (
              <CalendarSidebarUserGroup
                key={group.id}
                group={group}
                groups={userGroups}
                empty={members.length === 0}
                actions={groupActions}
                onRename={() => onRenameGroup(group)}
                onDelete={() => onDeleteGroup(group)}
                onShare={
                  onShareGroup && shareable.length > 0
                    ? () => onShareGroup(group, shareable)
                    : undefined
                }
              >
                {members.map(renderRow)}
              </CalendarSidebarUserGroup>
            );
          })}
      </div>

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

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
