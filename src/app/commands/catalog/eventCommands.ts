import type { CommandDefinition, CommandId } from "../command.types";
import { CALENDAR_ARGUMENT } from "./catalogArguments";

export const EVENT_COMMAND_DEFINITIONS = {
  "event.create": {
    label: "New event",
    category: "Events",
    names: ["new"],
    keywords: ["add", "appointment", "create event"],
    argument: {
      kind: "text",
      name: "date time title @calendar",
      prompt: "Describe the event",
      optional: true,
    },
  },
  "event.open": {
    label: "Open event details",
    category: "Events",
    names: ["open"],
    keywords: ["show event"],
  },
  "event.openNext": {
    label: "Open next event",
    category: "Events",
    names: ["upcoming"],
    keywords: ["next meeting", "coming up"],
  },
  "event.edit": {
    label: "Edit selected event",
    category: "Events",
    names: ["edit"],
    keywords: ["modify", "change event", "rename event"],
  },
  "event.duplicate": {
    label: "Duplicate selected event",
    category: "Events",
    names: ["duplicate"],
    keywords: ["clone", "repeat event"],
  },
  "event.move": {
    label: "Move selected event",
    category: "Events",
    names: ["move", "reschedule"],
    keywords: ["change date", "postpone"],
    argument: { kind: "date", name: "date", prompt: "Move to a date or time" },
  },
  "event.changeCalendar": {
    label: "Change calendar of selected event",
    category: "Events",
    names: ["calendar move"],
    keywords: ["transfer event"],
    argument: { ...CALENDAR_ARGUMENT, searchable: false },
  },
  "event.copy": {
    label: "Copy selected event",
    category: "Events",
    names: ["copy"],
  },
  "event.paste": {
    label: "Paste event at the cursor",
    category: "Events",
    names: ["paste"],
    keywords: ["duplicate here"],
  },
  "event.undo": {
    label: "Undo the last reschedule",
    category: "Events",
    names: ["undo"],
    keywords: ["revert move"],
  },
  "event.delete": {
    label: "Delete selected event",
    category: "Events",
    names: ["delete"],
    keywords: ["remove event"],
  },
  "search.open": {
    label: "Search events and tasks",
    category: "Events",
    names: ["find", "search"],
    argument: { kind: "text", name: "words", prompt: "Search events and tasks", optional: true },
  },
  "event.focus": {
    label: "Select a visible event",
    category: "Events",
    keywords: ["find event", "select event", "jump to event"],
  },
} satisfies Partial<Record<CommandId, CommandDefinition>>;
