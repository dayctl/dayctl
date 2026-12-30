import type { Command, CommandOption, CommandRegistry } from "../../../app/commands/command.types";
import type { RunCommand } from "../../../app/workspace/workspace.types";
import type { TaskCommandId } from "../../../app/commands/taskCommand.types";
import { createDateCommand } from "../../calendar/utils/calendarDateCommand";
import type { DateCommandContext } from "../../calendar/utils/calendarDateCommand";
import { getDateKey } from "../../../shared/calendarDate";
import type { DateDestination } from "../../../shared/dateExpression";
import type { TaskActions } from "./taskActions";
import { DUE_DATE_TIME_MESSAGE } from "./taskDates";
import { describeEstimate, ESTIMATE_CHOICES, parseEstimate } from "./taskEstimate";
import { parseTaskPriority, TASK_PRIORITIES, TASK_PRIORITY_LABELS } from "./taskFilter";
import { byPosition } from "./taskGroups";
import type { TaskIndex } from "./taskIndex";
import { countTasks, hasTag, isSameTag } from "./taskViews";
import type { TaskPriority } from "../task.types";
import { cleanTag, isTaskTag } from "./taskValidation";

const NONE = "none";

interface TaskArgumentOptions {
  index: TaskIndex;
  targets: readonly string[];
  availability: Pick<Command, "enabled" | "unavailable" | "contextual">;
  actions: TaskActions;
  dates: DateCommandContext;
  blockDuration: number;
  run: RunCommand;
  onPlan: (id: string) => void;
  after: () => void;
}

export function createTaskArgumentCommands({
  index,
  targets,
  availability,
  actions,
  dates,
  blockDuration,
  run,
  onPlan,
  after,
}: TaskArgumentOptions): CommandRegistry {
  const tasks = targets.flatMap((id) => index.data.tasks.get(id) ?? []);
  const every = (test: (task: (typeof tasks)[number]) => boolean) =>
    tasks.length > 0 && tasks.every(test);

  function ask(id: TaskCommandId, command: Partial<Command>, apply: (value: string) => void) {
    return {
      ...availability,
      ...command,
      execute: (_?: number, value?: string) => {
        if (value === undefined) return run(id);
        apply(value);
        after();
      },
    };
  }

  function askDate(
    id: TaskCommandId,
    label: string,
    clear: () => void,
    go: (value: string) => void,
    check?: (destination: DateDestination) => string | null,
  ) {
    const date = createDateCommand(dates, () => {}, check);
    const none: CommandOption = { value: NONE, label };

    return ask(
      id,
      {
        options: (text) => [none, ...(date.options?.(text) ?? [])],
        resolve: (text) =>
          text.trim().toLowerCase() === NONE
            ? { ok: true, value: NONE, description: label }
            : (date.resolve?.(text) ?? { ok: false, message: "" }),
      },
      (value) => (value === NONE ? clear() : go(value)),
    );
  }

  return {
    "task.due": askDate(
      "task.due",
      "No due date",
      () => actions.edit(targets, { dueDate: null }, "Due date"),
      (value) => actions.edit(targets, { dueDate: value }, "Due date"),
      ({ minute }) => (minute === undefined ? null : DUE_DATE_TIME_MESSAGE),
    ),
    "task.schedule": askDate(
      "task.schedule",
      "No scheduled date",
      () => actions.schedule(targets, null),
      (value) => {
        const [date, minute] = value.split(" ");

        if (minute === undefined) actions.schedule(targets, date);
        else {
          tasks.forEach(({ id, estimateMinutes }) =>
            actions.addBlock(id, {
              date,
              minute: Number(minute),
              duration: estimateMinutes ?? blockDuration,
            }),
          );
        }
      },
    ),
    "task.plan": {
      ...availability,
      enabled: targets.length === 1 && !tasks[0]?.completedAt,
      unavailable: "Select one open task first.",
      execute: () => onPlan(targets[0]),
    },
    "task.scheduleToday": {
      ...availability,
      execute: () => {
        actions.schedule(targets, getDateKey(dates.today));
        after();
      },
    },
    "task.estimate": ask(
      "task.estimate",
      {
        options: () => [
          { value: NONE, label: describeEstimate(null) },
          ...ESTIMATE_CHOICES.map((minutes) => ({
            value: String(minutes),
            label: describeEstimate(minutes),
            selected: every((task) => task.estimateMinutes === minutes),
          })),
        ],
        resolve: (text) => {
          if (text.trim().toLowerCase() === NONE) {
            return { ok: true, value: NONE, description: describeEstimate(null) };
          }
          const minutes = parseEstimate(text);

          return minutes === null
            ? { ok: false, message: "Enter a length such as 45m or 1h 30m, up to 24 hours." }
            : { ok: true, value: String(minutes), description: describeEstimate(minutes) };
        },
      },
      (value) =>
        actions.edit(
          targets,
          { estimateMinutes: value === NONE ? null : Number(value) },
          "Estimate",
        ),
    ),
    "task.priority": ask(
      "task.priority",
      {
        options: () =>
          TASK_PRIORITIES.map((name, priority) => ({
            value: name,
            label: TASK_PRIORITY_LABELS[priority as TaskPriority],
            selected: every((task) => task.priority === priority),
          })),
      },
      (value) => actions.edit(targets, { priority: parseTaskPriority(value) ?? 0 }, "Priority"),
    ),
    "task.move": ask(
      "task.move",
      {
        options: () => [
          { value: NONE, label: "No list", selected: every((task) => task.listId === null) },
          ...[...index.data.lists.values()].sort(byPosition).map((list) => ({
            value: list.id,
            label: list.name,
            input: list.name,
            color: list.color,
            selected: every((task) => task.listId === list.id),
          })),
        ],
      },
      (value) => actions.moveToList(targets, value === NONE ? null : value),
    ),
    "task.tag": ask(
      "task.tag",
      {
        options: () =>
          countTasks(index).tags.map(({ tag }) => ({
            value: tag,
            label: tag,
            selected: every((task) => hasTag(task, tag)),
          })),
        resolve: (text) => {
          const tag = cleanTag(text);
          const known = countTasks(index).tags.find((entry) => isSameTag(entry.tag, tag));

          return isTaskTag(tag)
            ? { ok: true, value: known?.tag ?? tag, description: `Tag “${known?.tag ?? tag}”` }
            : { ok: false, message: "Tags are single words of up to 50 characters." };
        },
      },
      (value) => actions.toggleTag(targets, value),
    ),
  };
}
