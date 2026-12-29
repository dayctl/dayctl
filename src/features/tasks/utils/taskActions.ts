import { formatMinute } from "../../../shared/formatters";
import { errorMessage } from "../../events/utils/errorMessage";
import { addCalendarDays, localDateTimeToIso } from "../../events/utils/eventDate";
import type { TaskStore } from "../store/taskStore";
import type { Task, TaskChange, TaskTimeBlock } from "../task.types";
import {
  completeTasks,
  createTask,
  createTimeBlock,
  duplicateTasks,
  editTasks,
  reopenTasks,
  setSomeday,
} from "./taskChanges";
import type { TaskDraft } from "./taskChanges";
import type { TaskIndex } from "./taskIndex";
import { convertToTask, moveTasksToList, placeTasks, shiftTasks } from "./taskMoves";
import { hasTag } from "./taskViews";

export interface TaskNotice {
  title: string;
  detail?: string;
  undo?: boolean;
}

interface TaskActionsOptions {
  store: TaskStore;
  getIndex: () => TaskIndex;
  onNotice: (notice: TaskNotice) => void;
}

export interface TaskPlace {
  date: string;
  minute: number;
  duration: number;
}

type TaskIds = readonly string[];

export function describeTasks(count: number): string {
  return count === 1 ? "Task" : `${count} tasks`;
}

function describeReleased(count: number): string {
  return count === 1
    ? "Its upcoming time block was removed from the calendar."
    : `${count} upcoming time blocks were removed from the calendar.`;
}

export function createTaskActions({ store, getIndex, onNotice }: TaskActionsOptions) {
  const save = (change: TaskChange, label: string) => store.change(change, label);
  const saveTasks = (tasks: Task[], label: string) => save({ tasks }, label);

  function saveReleasing(change: TaskChange, label: string, title: string) {
    const released = change.removedBlocks?.length ?? 0;

    save(change, label);
    if (released > 0) onNotice({ title, detail: describeReleased(released), undo: true });
  }

  function edit(ids: TaskIds, patch: Parameters<typeof editTasks>[2], label: string) {
    saveTasks(editTasks(getIndex(), ids, patch, new Date()), label);
  }

  function complete(ids: TaskIds) {
    const change = completeTasks(getIndex(), ids, new Date());
    saveReleasing(change, "Complete", `${describeTasks(ids.length)} completed`);
  }

  function reopen(ids: TaskIds) {
    save(reopenTasks(getIndex(), ids, new Date()), "Reopen");
  }

  function readStart(date: string, minute: number): Date | null {
    try {
      return new Date(localDateTimeToIso(date, formatMinute(minute)));
    } catch (error) {
      onNotice({ title: errorMessage(error, "Choose another time.") });
      return null;
    }
  }

  return {
    create: (draft: TaskDraft, after?: string | null, place?: TaskPlace | null): string | null => {
      const title = draft.title.trim();
      if (!title) return null;

      const index = getIndex();
      const tasks = createTask(index, { ...draft, title }, new Date(), after);
      const id = tasks.find((task) => !index.data.tasks.has(task.id))?.id ?? null;
      const start = place && readStart(place.date, place.minute);
      if (!id || (place && !start)) return null;

      const blocks = place && start ? [createTimeBlock(id, start, place.duration)] : [];
      save({ tasks, blocks }, "New task");

      return id;
    },
    edit,
    complete,
    reopen,
    toggle: (ids: TaskIds) => {
      const { tasks } = getIndex().data;

      if (ids.some((id) => !tasks.get(id)?.completedAt)) complete(ids);
      else reopen(ids);
    },
    remove: (ids: TaskIds) => {
      if (ids.length === 0) return;
      const { children } = getIndex();
      const nested = ids.flatMap((id) => (children.get(id) ?? []).map((task) => task.id));

      save({ removedTasks: [...new Set([...ids, ...nested])] }, "Delete");
      onNotice({ title: `${describeTasks(ids.length)} deleted`, undo: true });
    },
    duplicate: (ids: TaskIds) =>
      saveTasks(duplicateTasks(getIndex(), ids, new Date()), "Duplicate"),
    moveToList: (ids: TaskIds, listId: string | null) =>
      saveTasks(moveTasksToList(getIndex(), ids, listId, new Date()), "Move"),
    place: (ids: TaskIds, target: string, side: "before" | "after") =>
      saveTasks(placeTasks(getIndex(), ids, target, side), "Reorder"),
    shift: (ids: TaskIds, visible: TaskIds, direction: -1 | 1) =>
      saveTasks(shiftTasks(getIndex(), ids, visible, direction), "Reorder"),
    convert: (id: string) => saveTasks(convertToTask(getIndex(), id, new Date()), "Convert"),
    schedule: (ids: TaskIds, scheduledDate: string | null) =>
      edit(ids, scheduledDate ? { scheduledDate, someday: false } : { scheduledDate }, "Schedule"),
    someday: (ids: TaskIds) =>
      saveReleasing(
        setSomeday(getIndex(), ids, new Date()),
        "Someday",
        `${describeTasks(ids.length)} moved to Someday`,
      ),
    toggleTag: (ids: TaskIds, tag: string) => {
      const { tasks } = getIndex().data;
      const add = ids.some((id) => {
        const task = tasks.get(id);
        return task && !hasTag(task, tag);
      });

      edit(
        ids,
        (task) => {
          if (hasTag(task, tag) === add) return {};
          return {
            tags: add
              ? [...task.tags, tag]
              : task.tags.filter((other) => other.toLowerCase() !== tag.toLowerCase()),
          };
        },
        add ? "Add tag" : "Remove tag",
      );
    },
    addBlock: (taskId: string, { date, minute, duration }: TaskPlace) => {
      const task = getIndex().data.tasks.get(taskId);
      const start = readStart(date, minute);
      if (!start || !task) return null;

      const block = createTimeBlock(taskId, start, duration);
      save(
        {
          blocks: [block],
          tasks: task.someday
            ? editTasks(getIndex(), [taskId], { someday: false }, new Date())
            : [],
        },
        "Schedule",
      );

      return block;
    },
    setBlockTimes: (block: TaskTimeBlock, date: string, startMinute: number, endMinute: number) => {
      const start = readStart(date, startMinute);
      const endDate = endMinute > startMinute ? date : addCalendarDays(date, 1);
      const end = start && readStart(endDate, endMinute);
      if (!start || !end) return;

      save(
        { blocks: [{ ...block, startsAt: start.toISOString(), endsAt: end.toISOString() }] },
        "Move time block",
      );
    },
    editBlock: (block: TaskTimeBlock) => save({ blocks: [block] }, "Move time block"),
    removeBlock: (id: string) => {
      save({ removedBlocks: [id] }, "Remove time block");
      onNotice({ title: "Time block removed", undo: true });
    },
    undo: () => {
      const undone = store.undo();
      onNotice({ title: undone ? `Undone: ${undone.label.toLowerCase()}` : "Nothing to undo" });
    },
  };
}

export type TaskActions = ReturnType<typeof createTaskActions>;
