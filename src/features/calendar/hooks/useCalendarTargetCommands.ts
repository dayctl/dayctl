import type { CommandRegistry } from "../../../app/commands/command.types";
import type { CalendarEvent } from "../../events/event.types";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import type { CalendarCommandTarget } from "../utils/calendarCommandTarget";
import { createTargetCommands } from "../utils/calendarTargetCommands";
import type { TargetCommandId } from "../utils/calendarTargetCommands";
import type { useCalendarNavigation } from "./useCalendarNavigation";

type TargetContext = Parameters<typeof createTargetCommands>[3];

interface CalendarTargetCommandsOptions {
  blocked: () => boolean;
  events: readonly CalendarEvent[];
  timelineEvents: readonly CalendarEvent[];
  clipboardItem: Parameters<typeof createTargetCommands>[2];
  context: TargetContext;
  navigation: ReturnType<typeof useCalendarNavigation>;
  cancelEventHints: () => void;
  tasks: TasksController;
  onPlaceTask: (minute?: number) => void;
}

export function useCalendarTargetCommands({
  blocked,
  events,
  timelineEvents,
  clipboardItem,
  context,
  navigation,
  cancelEventHints,
  tasks,
  onPlaceTask,
}: CalendarTargetCommandsOptions) {
  function resolve(target: CalendarCommandTarget): CommandRegistry | null {
    if (blocked()) return null;

    let event: CalendarEvent | null = null;

    if (target.kind === "event") {
      const source = target.source === "timeline" ? timelineEvents : events;
      event = [...source, ...events].find((item) => item.id === target.eventId) ?? null;
      if (!event) return null;
    }

    return createTargetCommands(target, event, clipboardItem, context, tasks, onPlaceTask);
  }

  function getTargetActions(target: CalendarCommandTarget) {
    const registry = resolve(target);

    return (
      registry &&
      (Object.fromEntries(
        Object.entries(registry).map(([id, command]) => [id, command.enabled !== false]),
      ) as Partial<Record<TargetCommandId, boolean>>)
    );
  }

  function runTarget(target: CalendarCommandTarget, id: TargetCommandId) {
    const command = resolve(target)?.[id];

    if (!command || command.enabled === false) return;

    cancelEventHints();

    if (id !== "event.copy" && (target.kind === "slot" || target.source === "timeline")) {
      navigation.selectVisibleDate(target.date);
    }

    command.execute();
  }

  return { getTargetActions, runTarget };
}
