import type { CustomDayCount } from "../../features/calendar/calendar.types";
import type { RegionCommandId } from "./regionCommand.types";
import type { TaskCommandId } from "./taskCommand.types";

export type ViewCommandId =
  | "calendar.view.day"
  | "calendar.view.week"
  | "calendar.view.month"
  | `calendar.view.${CustomDayCount}days`;

export type CommandId =
  | TaskCommandId
  | RegionCommandId
  | "calendar.today"
  | "calendar.goto"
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
  | "calendar.view"
  | ViewCommandId
  | "event.create"
  | "event.open"
  | "event.edit"
  | "event.duplicate"
  | "event.move"
  | "event.changeCalendar"
  | "event.delete"
  | "event.copy"
  | "event.paste"
  | "event.undo"
  | "event.focus"
  | "event.openNext"
  | "event.next"
  | "event.previous"
  | "event.escape"
  | "selection.visual"
  | "selection.visualLine"
  | "selection.create"
  | "calendars.list"
  | "calendars.show"
  | "calendars.hide"
  | "calendars.toggle"
  | "calendars.default"
  | "calendars.add"
  | "calendars.import"
  | "calendars.export"
  | "calendars.newGroup"
  | "calendars.toggleGroup"
  | "sync.run"
  | "sync.status"
  | "sidebar.toggle"
  | "commandLine.open"
  | "search.open"
  | "palette.open"
  | "help.open"
  | "settings.open"
  | "notifications.settings"
  | "notifications.history"
  | "notifications.test"
  | "notifications.snooze"
  | "notifications.dismiss"
  | "menuBar.toggle"
  | "updates.check"
  | "appearance.theme"
  | "appearance.scale"
  | "scale.increase"
  | "scale.decrease"
  | "scale.reset"
  | "appearance.accent"
  | "appearance.eventStyle"
  | "appearance.motion"
  | "appearance.layout"
  | "keyboard.profile"
  | "keyboard.customize"
  | "view.toggleTimeline"
  | "view.toggleStatusBar"
  | "view.toggleCursor"
  | "view.toggleToolbar"
  | "view.toggleContextPanel"
  | "view.toggleGridLines"
  | "view.togglePastEvents"
  | "view.toggleWeekNumbers"
  | "view.toggleScheduledTime"
  | "config.open"
  | "config.reveal"
  | "config.reload"
  | "config.validate"
  | "config.export"
  | "application.version"
  | "application.diagnostics"
  | "application.commands"
  | "application.help"
  | "application.quit";

export type CommandCategory =
  "Events" | "Tasks" | "Navigate" | "Calendars" | "View" | "Appearance" | "Application";

export interface CommandArgument {
  kind: "choice" | "date" | "text";
  name: string;
  prompt: string;
  optional?: boolean;
  searchable?: boolean;
}

export interface CommandDefinition {
  label: string;
  category: CommandCategory;
  names?: readonly string[];
  keywords?: readonly string[];
  argument?: CommandArgument;
  palette?: boolean;
}

export interface CommandOption {
  value: string;
  label: string;
  input?: string;
  title?: string;
  group?: string;
  detail?: string;
  color?: string;
  selected?: boolean;
}

export type ArgumentResult =
  { ok: true; value: string; description?: string } | { ok: false; message: string };

export interface Command {
  label?: string;
  execute: (count?: number, argument?: string) => void;
  enabled?: boolean;
  unavailable?: string;
  contextual?: boolean;
  selected?: boolean;
  options?: (text: string) => readonly CommandOption[];
  resolve?: (text: string) => ArgumentResult;
}

export type CommandRegistry = Partial<Record<CommandId, Command>>;

export interface CommandCall {
  id: CommandId;
  argument?: string;
  line: string;
}

export interface CommandOutput {
  title: string;
  description?: string;
  rows: readonly { term: string; detail?: string }[];
}
