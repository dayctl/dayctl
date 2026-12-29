import { CALENDAR_VIEWS, getViewCommand } from "../../features/calendar/utils/calendarViews";
import type { CommandId } from "../commands/command.types";
import type { KeyBinding, KeyboardMode } from "./keyboardEngine";
import { formatSequence } from "./sequenceFormat";

export type CalendarKeyBinding = KeyBinding<CommandId>;

const NORMAL: readonly KeyboardMode[] = ["normal"];
const SELECTING: readonly KeyboardMode[] = ["visual", "visualLine"];
const ANY: readonly KeyboardMode[] = ["normal", ...SELECTING];

function motion(
  keys: string,
  command: CommandId,
  description: string,
  options: Partial<CalendarKeyBinding> = {},
): CalendarKeyBinding {
  return {
    keys: [...keys],
    modes: ANY,
    command,
    group: "Motion",
    description,
    ...options,
  };
}

const COUNTED = { countable: true, repeatable: true, hint: true } as const;

export const KEY_BINDINGS: readonly CalendarKeyBinding[] = [
  motion("h", "calendar.previousDay", "Previous day", COUNTED),
  motion("l", "calendar.nextDay", "Next day", COUNTED),
  motion("j", "calendar.nextSlot", "Next time slot, or next week in Month", COUNTED),
  motion("k", "calendar.previousSlot", "Previous time slot, or previous week in Month", COUNTED),
  motion("H", "calendar.previousMonth", "Previous month", { countable: true, repeatable: true }),
  motion("L", "calendar.nextMonth", "Next month", { countable: true, repeatable: true }),
  motion("[", "calendar.previousPeriod", "Previous period", { countable: true, repeatable: true }),
  motion("]", "calendar.nextPeriod", "Next period", { countable: true, repeatable: true }),
  motion("gg", "calendar.startOfMonth", "Start of month"),
  motion("G", "calendar.endOfMonth", "End of month"),
  motion("0", "calendar.firstSlot", "First time slot of the day"),
  motion("$", "calendar.lastSlot", "Last time slot of the day"),
  motion("t", "calendar.today", "Today", { hint: true }),

  ...CALENDAR_VIEWS.map(({ value, label, shortcut }) => ({
    keys: [...shortcut],
    modes: NORMAL,
    command: getViewCommand(value),
    group: "Views",
    description: `${label} view`,
    hint: typeof value !== "number",
  })),

  {
    keys: ["v"],
    modes: ANY,
    command: "selection.visual",
    group: "Selection",
    description: "Select a time range",
    hint: true,
  },
  {
    keys: ["V"],
    modes: ANY,
    command: "selection.visualLine",
    group: "Selection",
    description: "Select whole days",
    hint: true,
  },
  {
    keys: ["a"],
    modes: NORMAL,
    command: "event.create",
    group: "Events",
    description: "New event at the cursor",
    hint: true,
  },
  {
    keys: ["a"],
    modes: SELECTING,
    command: "selection.create",
    group: "Selection",
    description: "New event from the selection",
    hint: true,
  },
  {
    keys: ["Enter"],
    modes: NORMAL,
    command: "event.open",
    group: "Events",
    description: "Open the selected event, or create at the cursor",
  },
  {
    keys: ["Enter"],
    modes: SELECTING,
    command: "selection.create",
    group: "Selection",
    description: "New event from the selection",
  },
  {
    keys: ["e"],
    modes: NORMAL,
    command: "event.edit",
    group: "Events",
    description: "Edit the selected event",
    hint: true,
  },
  {
    keys: ["x"],
    modes: NORMAL,
    command: "event.delete",
    group: "Events",
    description: "Delete the selected event",
    hint: true,
  },
  {
    keys: ["y"],
    modes: NORMAL,
    command: "event.copy",
    group: "Events",
    description: "Copy the selected event",
  },
  {
    keys: ["p"],
    modes: NORMAL,
    command: "event.paste",
    group: "Events",
    description: "Paste a copy at the cursor",
  },
  {
    keys: ["u"],
    modes: NORMAL,
    command: "event.undo",
    group: "Events",
    description: "Undo the last reschedule",
  },
  {
    keys: ["f"],
    modes: NORMAL,
    command: "event.focus",
    group: "Events",
    description: "Find a visible event",
  },
  {
    keys: ["Tab"],
    modes: NORMAL,
    command: "event.next",
    group: "Events",
    description: "Next event while in event focus",
  },
  {
    keys: ["Shift+Tab"],
    modes: NORMAL,
    command: "event.previous",
    group: "Events",
    description: "Previous event while in event focus",
  },
  {
    keys: ["b"],
    modes: NORMAL,
    command: "sidebar.toggle",
    group: "Interface",
    description: "Toggle the sidebar",
  },
  {
    keys: [":"],
    modes: NORMAL,
    command: "commandLine.open",
    group: "Interface",
    description: "Command line",
    hint: true,
  },
  {
    keys: ["?"],
    modes: ANY,
    command: "help.open",
    group: "Interface",
    description: "Keyboard shortcuts",
    hint: true,
  },
  {
    keys: ["Escape"],
    modes: ANY,
    command: "event.escape",
    group: "Interface",
    description: "Cancel",
    hint: true,
  },
];

export function formatKeyLabel(keys: readonly string[]): string {
  return keys.every((key) => key.length === 1) ? keys.join("") : formatSequence(keys.join(" "));
}

export function getBindingLabel({ keys }: Pick<CalendarKeyBinding, "keys">): string {
  return formatKeyLabel(keys);
}
