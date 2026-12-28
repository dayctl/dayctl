import type { DropdownMenuItem } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import type { CalendarSidebarActions } from "./calendarSidebarActions.types";

function getGroupItem(
  calendar: Calendar,
  { groups = [], groupActions, onCreateGroup }: CalendarSidebarActions,
): DropdownMenuItem[] {
  if (!groupActions || !onCreateGroup) return [];

  return [
    {
      label: "Group",
      items: [
        ...groups.map(({ id, name }) => ({
          id,
          label: name,
          selected: calendar.groupId === id,
          onSelect: () => void groupActions.assign(calendar.id, id),
        })),
        ...(calendar.groupId
          ? [
              {
                id: "none",
                label: "Remove from group",
                separatorBefore: true,
                onSelect: () => void groupActions.assign(calendar.id, null),
              },
            ]
          : []),
        {
          id: "new",
          label: "New group…",
          separatorBefore: groups.length > 0 && !calendar.groupId,
          onSelect: () => onCreateGroup(calendar),
        },
      ],
    },
  ];
}

function getMoveItems(
  calendar: Calendar,
  { onMove, canMove }: CalendarSidebarActions,
): DropdownMenuItem[] {
  if (!onMove || !canMove) return [];

  return [
    { label: "Move up", step: -1 as const },
    { label: "Move down", step: 1 as const },
  ].map(({ label, step }) => ({
    label,
    disabled: !canMove(calendar, step),
    onSelect: () => onMove(calendar, step),
  }));
}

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
    ...getGroupItem(calendar, actions),
    ...getMoveItems(calendar, actions),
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
