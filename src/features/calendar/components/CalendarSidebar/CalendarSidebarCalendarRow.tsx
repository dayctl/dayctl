import { useState } from "react";
import type { KeyboardEvent } from "react";
import { CircleAlert, Ellipsis, Lock, Users } from "lucide-react";

import { DropdownMenu } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { getSourceLabel } from "../../../calendars/calendarProviders";
import type { CalendarSidebarActions } from "./calendarSidebarActions.types";
import { getCalendarMenuItems } from "./calendarSidebarMenuItems";
import { getMoveStep } from "../../../../shared/interactions/getMoveStep";
import { CalendarVisibilityToggle } from "./CalendarVisibilityToggle";

interface CalendarSidebarCalendarRowProps {
  calendar: Calendar;
  deletable: boolean;
  actions: CalendarSidebarActions;
}

export function CalendarSidebarCalendarRow({
  calendar,
  deletable,
  actions,
}: CalendarSidebarCalendarRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const state = getCalendarState(calendar);
  const place = calendar.accountEmail || getSourceLabel(calendar.source);

  function moveByKey(event: KeyboardEvent) {
    const step = getMoveStep(event);
    if (!step || !actions.onMove) return;
    event.preventDefault();
    event.stopPropagation();
    actions.onMove(calendar, step);
  }

  return (
    <div
      data-calendar-id={calendar.id}
      data-marked={state !== null || undefined}
      className="calendar-sidebar__calendar-row group grid min-w-0 items-center gap-1 pl-3 text-sm"
      onKeyDown={moveByKey}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <CalendarVisibilityToggle
        name={calendar.name}
        color={calendar.color}
        visible={calendar.visible}
        onChange={(visible) => actions.onToggleCalendar(calendar.id, visible)}
      />
      <span className="min-w-0 truncate" title={`${calendar.name}, ${place}`}>
        {calendar.name}
      </span>
      {state && (
        <span
          className={`flex shrink-0 ${calendar.accessLost ? "text-warning" : "text-tertiary"}`}
          role="img"
          aria-label={state.label}
          title={state.label}
        >
          <state.icon className="size-icon-sm" aria-hidden="true" />
        </span>
      )}
      <DropdownMenu
        icon={Ellipsis}
        triggerAriaLabel={`${calendar.name} actions`}
        triggerClassName="calendar-sidebar__calendar-actions"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        items={getCalendarMenuItems(calendar, deletable, actions)}
      />
    </div>
  );
}

function getCalendarState({ source, accessLevel, accessLost }: Calendar) {
  if (accessLost) return { label: "No longer shared with you", icon: CircleAlert };
  if (!isWritableCalendar({ accessLevel })) return { label: "Read-only", icon: Lock };
  if (accessLevel === "writer" && (source === "google" || source === "outlook")) {
    return { label: "Shared with you", icon: Users };
  }
  return null;
}
