import type { Calendar, UserCalendarGroup } from "../../../calendars/calendar.types";
import type { CalendarGroupActions } from "../../../calendars/calendarGroupActions";
import type { ExportFormat } from "../../../calendars/setup/transfer.types";

export interface CalendarSidebarActions {
  onToggleCalendar: (id: string, visible: boolean) => void;
  onEditCalendar: (calendar: Calendar) => void;
  onDeleteCalendar: (calendar: Calendar) => void;
  onSetDefault: (calendar: Calendar) => void;
  onExport?: (id: string, format: ExportFormat) => void;
  onShare?: (calendar: Calendar) => void;
  canShare?: (calendar: Calendar) => boolean;
  onMove?: (calendar: Calendar, step: -1 | 1) => void;
  canMove?: (calendar: Calendar, step: -1 | 1) => boolean;
  onDiscard?: (calendar: Calendar) => void;
  groups?: readonly UserCalendarGroup[];
  groupActions?: CalendarGroupActions | null;
  onCreateGroup?: (calendar: Calendar) => void;
  onShareGroup?: (group: UserCalendarGroup, calendars: readonly Calendar[]) => void;
}
