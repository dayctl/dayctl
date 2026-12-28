import type { CommandDefinition, CommandId } from "../command.types";

export const SHORTCUT_COMMAND_DEFINITIONS = {
  "palette.open": { label: "Command palette", category: "Application", palette: false },
  "calendar.nextDay": { label: "Next day", category: "Navigate", palette: false },
  "calendar.previousDay": { label: "Previous day", category: "Navigate", palette: false },
  "calendar.nextSlot": { label: "Next time slot", category: "Navigate", palette: false },
  "calendar.previousSlot": { label: "Previous time slot", category: "Navigate", palette: false },
  "calendar.firstSlot": { label: "First time slot", category: "Navigate", palette: false },
  "calendar.lastSlot": { label: "Last time slot", category: "Navigate", palette: false },
  "calendar.startOfMonth": { label: "Start of month", category: "Navigate", palette: false },
  "calendar.endOfMonth": { label: "End of month", category: "Navigate", palette: false },
  "event.next": { label: "Next event", category: "Events", palette: false },
  "event.previous": { label: "Previous event", category: "Events", palette: false },
  "event.escape": { label: "Cancel", category: "Application", palette: false },
  "selection.visual": { label: "Select a time range", category: "Events", palette: false },
  "selection.visualLine": { label: "Select whole days", category: "Events", palette: false },
  "selection.create": {
    label: "New event from the selection",
    category: "Events",
    palette: false,
  },
} satisfies Partial<Record<CommandId, CommandDefinition>>;
