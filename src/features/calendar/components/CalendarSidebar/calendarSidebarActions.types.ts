import type { Calendar } from "../../../calendars/calendar.types";
import type { ExportFormat } from "../../../calendars/setup/transfer.types";

export interface CalendarSidebarActions {
  onToggleCalendar: (id: string, visible: boolean) => void;
  onEditCalendar: (calendar: Calendar) => void;
  onDeleteCalendar: (calendar: Calendar) => void;
  onSetDefault: (calendar: Calendar) => void;
  onExport?: (id: string, format: ExportFormat) => void;
  onShare?: (calendar: Calendar) => void;
  canShare?: (calendar: Calendar) => boolean;
  onDiscard?: (calendar: Calendar) => void;
}
