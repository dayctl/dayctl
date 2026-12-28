import type { CommandDefinition, CommandId } from "../command.types";
import { CALENDAR_ARGUMENT } from "./catalogArguments";

export const CALENDAR_COMMAND_DEFINITIONS = {
  "calendars.toggle": {
    label: "Show or hide a calendar",
    category: "Calendars",
    names: ["calendar toggle"],
    argument: CALENDAR_ARGUMENT,
  },
  "calendars.show": {
    label: "Show a calendar",
    category: "Calendars",
    names: ["calendar show"],
    argument: CALENDAR_ARGUMENT,
    palette: false,
  },
  "calendars.hide": {
    label: "Hide a calendar",
    category: "Calendars",
    names: ["calendar hide"],
    argument: CALENDAR_ARGUMENT,
    palette: false,
  },
  "calendars.default": {
    label: "Set the default calendar",
    category: "Calendars",
    names: ["calendar default"],
    keywords: ["new events"],
    argument: { ...CALENDAR_ARGUMENT, searchable: false },
  },
  "calendars.list": {
    label: "List calendars",
    category: "Calendars",
    names: ["calendar list", "calendars"],
  },
  "calendars.add": {
    label: "Add calendar",
    category: "Calendars",
    names: ["calendar add"],
    keywords: ["connect", "account", "subscribe", "google", "outlook", "icloud", "caldav"],
  },
  "calendars.import": {
    label: "Import a calendar file",
    category: "Calendars",
    names: ["import"],
    keywords: ["ics", "csv", "excel", "xlsx"],
  },
  "calendars.export": {
    label: "Export a calendar",
    category: "Calendars",
    names: ["export"],
    keywords: ["ics", "backup"],
    argument: { ...CALENDAR_ARGUMENT, searchable: false },
  },
  "calendars.newGroup": {
    label: "New calendar group",
    category: "Calendars",
    names: ["group new"],
    argument: { kind: "text", name: "name", prompt: "Name the group" },
  },
  "calendars.toggleGroup": {
    label: "Show or hide a calendar group",
    category: "Calendars",
    names: ["group toggle"],
    argument: { kind: "choice", name: "group", prompt: "Choose a group" },
  },
  "sync.run": {
    label: "Sync calendars",
    category: "Calendars",
    names: ["sync"],
    keywords: ["refresh", "synchronize"],
    argument: { kind: "choice", name: "account", prompt: "Choose an account", optional: true },
  },
  "sync.status": {
    label: "Show sync status",
    category: "Calendars",
    names: ["sync status"],
    keywords: ["accounts", "last sync"],
  },
} satisfies Partial<Record<CommandId, CommandDefinition>>;
