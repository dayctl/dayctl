import type { CustomDayCount } from "../../features/calendar/calendar.types";

export type ViewCommandId =
  | "calendar.view.day"
  | "calendar.view.week"
  | "calendar.view.month"
  | `calendar.view.${CustomDayCount}days`;

export type CommandId =
  | "calendar.today"
  | "calendar.nextDay"
  | "calendar.previousDay"
  | "calendar.nextSlot"
  | "calendar.previousSlot"
  | "calendar.firstSlot"
  | "calendar.lastSlot"
  | "calendar.nextMonth"
  | "calendar.previousMonth"
  | "calendar.startOfMonth"
  | "calendar.endOfMonth"
  | "calendar.nextPeriod"
  | "calendar.previousPeriod"
  | "calendar.open"
  | ViewCommandId
  | "event.create"
  | "event.open"
  | "event.edit"
  | "event.delete"
  | "event.copy"
  | "event.paste"
  | "event.undo"
  | "event.focus"
  | "event.next"
  | "event.previous"
  | "event.escape"
  | "selection.visual"
  | "selection.visualLine"
  | "selection.create"
  | "sidebar.toggle"
  | "commandLine.open"
  | "search.open"
  | "help.open"
  | "settings.open"
  | "updates.check"
  | "application.quit";

export interface Command {
  label: string;
  execute: (count?: number) => void;
  enabled?: boolean;
}

export type CommandRegistry = Partial<Record<CommandId, Command>>;
