import type { CommandRegistry } from "../../../app/commands/command.types";
import type { RunCommand } from "../../../app/workspace/workspace.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import { parseTaskItemId } from "../../events/utils/taskItem";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { removeTaskItem } from "../../tasks/utils/taskCalendarItems";
import { getUnplannedTasks } from "../../tasks/utils/unplannedTasks";

interface TaskPlaceOptions {
  tasks: TasksController;
  date: Date;
  minute: number;
  duration: number | null;
  defaultDuration: number;
  busy: boolean;
  run: RunCommand;
  after: () => void;
}

export function createTaskPlaceCommand({
  tasks,
  date,
  minute,
  duration,
  defaultDuration,
  busy,
  run,
  after,
}: TaskPlaceOptions): CommandRegistry {
  return {
    "task.place": {
      enabled: !busy && tasks.snapshot.status === "ready",
      options: () =>
        getUnplannedTasks(tasks.index).map((task) => ({ value: task.id, label: task.title })),
      execute: (_, id) => {
        if (id === undefined) return run("task.place");
        const estimate = tasks.index.data.tasks.get(id)?.estimateMinutes;
        const length = duration ?? estimate ?? defaultDuration;
        const place = { date: getDateKey(date), minute, duration: length };
        if (!tasks.actions.addBlock(id, place)) return;
        after();
        tasks.notice.show({ title: "Task scheduled", undo: true });
      },
    },
  };
}

export function createTaskItemCommands(
  event: CalendarEvent | null,
  tasks: TasksController,
  changeable: boolean,
): CommandRegistry {
  const task = event?.task;
  if (!event || !task) {
    return {
      "task.plan": { enabled: false, unavailable: "Select a task first.", execute: () => {} },
    };
  }

  const target = parseTaskItemId(event.id);

  const refused = {
    contextual: true,
    enabled: false,
    unavailable: "This is not available for tasks.",
    execute: () => {},
  };

  return {
    "event.duplicate": refused,
    "event.copy": refused,
    "event.changeCalendar": refused,
    "event.delete": {
      contextual: true,
      label: target?.kind === "due" ? "Remove due date" : "Remove time block",
      enabled: changeable,
      execute: () => removeTaskItem(tasks.actions, event),
    },
    "task.plan": {
      contextual: true,
      label: target?.kind === "block" ? "Move time block with the cursor" : undefined,
      enabled: changeable && !task.completed,
      unavailable: "Reopen the task first.",
      execute: () => tasks.startPlan(task.id, target?.kind === "block" ? target.id : null),
    },
    "task.toggle": {
      contextual: true,
      enabled: changeable,
      execute: () => tasks.toggle([task.id]),
    },
    "task.delete": {
      contextual: true,
      enabled: changeable,
      execute: () => tasks.requestDelete([task.id]),
    },
  };
}
