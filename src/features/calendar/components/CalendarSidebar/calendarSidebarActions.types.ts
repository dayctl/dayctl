import type { Calendar } from "../../../calendars/calendar.types";

export interface CalendarSidebarActions {
  onToggleCalendar: (id: string, visible: boolean) => void;
  onEditCalendar: (calendar: Calendar) => void;
  onDeleteCalendar: (calendar: Calendar) => void;
  onSetDefault: (calendar: Calendar) => void;
  onDiscard?: (calendar: Calendar) => void;
}
