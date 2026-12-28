import type { CommandRegistry } from "../../../app/commands/command.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { EventClipboardItem } from "../../events/utils/eventClipboard";
import { pasteEventDraft } from "../../events/utils/eventClipboard";
import { DEFAULT_START_MINUTE } from "../../events/utils/eventForm";
import type { CalendarCommandTarget } from "./calendarCommandTarget";
import { createEventCommands } from "./calendarEventCommands";
import { getAllDaySelection } from "./calendarSelection";
import { selectionToDraft } from "./calendarSelectionDraft";

const TARGET_COMMANDS = {
  event: ["event.open", "event.edit", "event.copy", "event.delete"],
  slot: ["event.create", "event.paste"],
} as const;

export type TargetCommandId = (typeof TARGET_COMMANDS)[keyof typeof TARGET_COMMANDS][number];

type SharedContext = Omit<
  Parameters<typeof createEventCommands>[0],
  "selectedEvent" | "eventAnchor" | "selectedDate" | "minute" | "pastedDraft" | "busy"
>;

export function createTargetCommands(
  target: CalendarCommandTarget,
  event: CalendarEvent | null,
  clipboardItem: EventClipboardItem | null,
  context: SharedContext,
): CommandRegistry {
  const date = getDateKey(target.date);
  const minute = target.kind === "slot" ? target.minute : undefined;
  const registry = createEventCommands({
    ...context,
    selectedEvent: event,
    eventAnchor: target.kind === "event" ? { source: target.source, date } : undefined,
    selectedDate: target.date,
    minute: minute ?? DEFAULT_START_MINUTE,
    pastedDraft:
      target.kind === "slot" && clipboardItem
        ? pasteEventDraft(clipboardItem, date, minute ?? DEFAULT_START_MINUTE)
        : null,
    busy: false,
  });
  const create = registry["event.create"];

  if (target.kind === "slot" && target.allDay && create) {
    registry["event.create"] = {
      ...create,
      execute: () => context.overlay.create(selectionToDraft(getAllDaySelection(date, date)), date),
    };
  }

  return Object.fromEntries(TARGET_COMMANDS[target.kind].map((id) => [id, registry[id]]));
}
