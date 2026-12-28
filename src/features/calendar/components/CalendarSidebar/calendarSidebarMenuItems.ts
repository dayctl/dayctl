import type { DropdownMenuItem } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import type { CalendarSidebarActions } from "./calendarSidebarActions.types";

export function getCalendarMenuItems(
  calendar: Calendar,
  deletable: boolean,
  actions: CalendarSidebarActions,
): DropdownMenuItem[] {
  const { onExport, onShare, onDiscard } = actions;

  if (calendar.accessLost) {
    return onDiscard
      ? [
          {
            label: "Remove calendar…",
            destructive: true,
            onSelect: () => onDiscard(calendar),
          },
        ]
      : [];
  }

  return [
    {
      label: canRenameCalendar(calendar) ? "Edit calendar" : "Change display color",
      onSelect: () => actions.onEditCalendar(calendar),
    },
    ...(isWritableCalendar(calendar)
      ? [
          {
            label: calendar.isDefault ? "Default calendar" : "Set as default",
            disabled: calendar.isDefault,
            onSelect: () => actions.onSetDefault(calendar),
          },
        ]
      : []),
    ...(onShare && actions.canShare?.(calendar)
      ? [{ label: "Share…", onSelect: () => onShare(calendar) }]
      : []),
    ...(onExport
      ? [
          {
            label: "Export",
            items: [
              {
                label: "Calendar file (.ics)",
                onSelect: () => onExport(calendar.id, "ics"),
              },
              { label: "Spreadsheet (.csv)", onSelect: () => onExport(calendar.id, "csv") },
            ],
          },
        ]
      : []),
    ...(calendar.source === "local"
      ? [
          {
            label: "Delete calendar",
            separatorBefore: true,
            disabled: !deletable,
            destructive: true,
            onSelect: () => actions.onDeleteCalendar(calendar),
          },
        ]
      : []),
  ];
}
