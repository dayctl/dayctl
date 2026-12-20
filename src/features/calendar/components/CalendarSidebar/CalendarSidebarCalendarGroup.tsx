import { useId } from "react";
import { ChevronRight, Ellipsis, Laptop, Lock, Mail } from "lucide-react";
import { DropdownMenu } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { canRenameCalendar } from "../../../calendars/calendarRename";

import type { CalendarGroup } from "../../../calendars/groupCalendars";
import { CalendarVisibilityToggle } from "./CalendarVisibilityToggle";

interface CalendarSidebarCalendarGroupProps {
  group: CalendarGroup;
  expanded: boolean;
  onToggle: () => void;
  onToggleCalendar: (id: string, visible: boolean) => void;
  onEditCalendar: (calendar: Calendar) => void;
  onDeleteCalendar: (calendar: Calendar) => void;
  onSetDefault: (calendar: Calendar) => void;
}

export function CalendarSidebarCalendarGroup({
  group,
  expanded,
  onToggle,
  onToggleCalendar,
  onEditCalendar,
  onDeleteCalendar,
  onSetDefault,
}: CalendarSidebarCalendarGroupProps) {
  const id = useId();
  const Icon = group.source === "local" ? Laptop : Mail;

  return (
    <div className="min-w-0">
      <button
        type="button"
        className="flex min-h-control-compact w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1 text-left text-xs font-medium text-secondary hover:bg-surface-hover focus-visible:bg-focus-background"
        aria-expanded={expanded}
        aria-controls={id}
        title={group.label}
        onClick={onToggle}
      >
        <ChevronRight
          className="size-icon-sm shrink-0 transition-transform"
          style={{
            transform: expanded ? "rotate(90deg)" : undefined,
          }}
          aria-hidden="true"
        />

        <Icon className="size-icon-sm shrink-0" aria-hidden="true" />

        <span className="min-w-0 truncate">{group.label}</span>
      </button>

      <div id={id} hidden={!expanded}>
        {group.calendars.map((calendar) => (
          <div
            key={calendar.id}
            data-calendar-id={calendar.id}
            className="calendar-sidebar__calendar-row group grid min-w-0 items-center gap-1 pl-3 text-sm"
          >
            <CalendarVisibilityToggle
              name={calendar.name}
              color={calendar.color}
              visible={calendar.visible}
              onChange={(visible) => onToggleCalendar(calendar.id, visible)}
            />

            <CalendarSidebarCalendarName calendar={calendar} />
            <DropdownMenu
              icon={Ellipsis}
              triggerAriaLabel={`${calendar.name} actions`}
              triggerClassName="calendar-sidebar__calendar-actions"
              items={[
                ...(canRenameCalendar(calendar)
                  ? [{ label: "Edit calendar", onSelect: () => onEditCalendar(calendar) }]
                  : [{ label: "Change display color", onSelect: () => onEditCalendar(calendar) }]),
                ...(calendar.accessLevel === "owner" || calendar.accessLevel === "writer"
                  ? [
                      {
                        label: calendar.isDefault ? "Default calendar" : "Set as default",
                        disabled: calendar.isDefault,
                        onSelect: () => onSetDefault(calendar),
                      },
                    ]
                  : []),
                ...(calendar.source === "local"
                  ? [
                      {
                        label: "Delete calendar",
                        separatorBefore: true,
                        disabled:
                          group.calendars.filter(
                            (item) =>
                              item.source === "local" &&
                              ["owner", "writer"].includes(item.accessLevel),
                          ).length <= 1,
                        destructive: true,
                        onSelect: () => onDeleteCalendar(calendar),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function CalendarSidebarCalendarName({ calendar }: { calendar: Calendar }) {
  const name = (
    <span className="min-w-0 truncate" title={calendar.name}>
      {calendar.name}
    </span>
  );

  if (calendar.accessLevel === "owner" || calendar.accessLevel === "writer") return name;

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {name}
      <span className="flex shrink-0 text-tertiary" role="img" aria-label="Read-only">
        <Lock className="size-icon-sm" aria-hidden="true" />
      </span>
    </span>
  );
}
