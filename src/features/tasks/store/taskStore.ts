import { errorMessage } from "../../events/utils/errorMessage";
import type { TaskChange, TaskData, TaskPage, TaskRange } from "../task.types";
import { COMPLETED_PAGE_SIZE } from "../taskRepository";
import type { TaskRepository } from "../taskRepository";
import {
  applyTaskChange,
  createTaskData,
  diffTaskData,
  EMPTY_TASK_DATA,
  isEmptyTaskChange,
} from "./taskData";
import type { TaskSnapshot, TaskUndo } from "./taskStore.types";

const UNDO_LIMIT = 20;

interface PendingChange {
  change: TaskChange;
  label: string;
  undo: TaskUndo | null;
}

export type TaskStore = ReturnType<typeof createTaskStore>;

export function createTaskStore(repository: TaskRepository) {
  const listeners = new Set<() => void>();
  let confirmed: TaskData = EMPTY_TASK_DATA;
  let pending: readonly PendingChange[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  let loaded = false;
  let snapshot: TaskSnapshot = {
    data: EMPTY_TASK_DATA,
    status: "idle",
    loadError: null,
    failure: null,
    saving: false,
    completed: "none",
    undo: [],
  };

  function update(next: Partial<TaskSnapshot>) {
    snapshot = { ...snapshot, ...next };
    listeners.forEach((listener) => listener());
  }

  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }

  function shown(): TaskData {
    return pending.reduce((data, { change }) => applyTaskChange(data, change), confirmed);
  }

  function merge(page: TaskPage) {
    confirmed = applyTaskChange(confirmed, page);
    return shown();
  }

  function read<T>(work: () => Promise<T>): Promise<T | null> {
    return enqueue(async () => {
      try {
        const result = await work();
        if (snapshot.loadError) update({ loadError: null });
        return result;
      } catch (error) {
        update({ loadError: errorMessage(error, "Unable to load tasks.") });
        return null;
      }
    });
  }

  async function save(entry: PendingChange) {
    if (!pending.includes(entry)) return;

    try {
      await repository.change(entry.change);
      confirmed = applyTaskChange(confirmed, entry.change);
      pending = pending.filter((other) => other !== entry);
      update({ saving: pending.length > 0 });
    } catch (error) {
      const dropped = pending;
      pending = [];
      update({
        data: confirmed,
        saving: false,
        failure: {
          message: errorMessage(error, "Unable to save this change."),
          changes: dropped.map(({ change, label }) => ({ change, label })),
        },
        undo: snapshot.undo.filter((undo) => !dropped.some((other) => other.undo === undo)),
      });
    }
  }

  function commit(
    change: TaskChange,
    label: string,
    undo: TaskUndo | null,
    stack: readonly TaskUndo[],
  ) {
    const entry = { change, label, undo };
    pending = [...pending, entry];
    update({
      data: applyTaskChange(snapshot.data, change),
      saving: true,
      failure: null,
      undo: undo ? [...stack, undo].slice(-UNDO_LIMIT) : stack,
    });
    void enqueue(() => save(entry));
  }

  function load(): Promise<void> {
    if (snapshot.status === "loading") return Promise.resolve();
    update({ status: "loading", loadError: null });

    return enqueue(async () => {
      try {
        confirmed = createTaskData(await repository.listOpen());
        loaded = true;
        update({ data: shown(), status: "ready", completed: "none" });
      } catch (error) {
        update({ status: "failed", loadError: errorMessage(error, "Unable to load tasks.") });
      }
    });
  }

  function change(next: TaskChange, label: string, undoable = true) {
    if (!loaded || isEmptyTaskChange(next)) return;

    const inverse = undoable
      ? diffTaskData(applyTaskChange(snapshot.data, next), snapshot.data)
      : null;
    commit(next, label, inverse && { label, change: inverse }, undoable ? snapshot.undo : []);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    load,
    change,
    undo: (): TaskUndo | null => {
      const last = snapshot.undo[snapshot.undo.length - 1];
      if (snapshot.undo.length === 0) return null;

      commit(last.change, last.label, null, snapshot.undo.slice(0, -1));
      return last;
    },
    retry: () => {
      const changes = snapshot.failure?.changes ?? [];
      update({ failure: null });
      changes.forEach((failed) => change(failed.change, failed.label));
    },
    dismissFailure: () => update({ failure: null }),
    loadCompleted: () =>
      read(async () => {
        const before = snapshot.completed;
        if (before === "all") return;

        const page = await repository.listCompleted(before === "none" ? {} : { before });
        const own = page.tasks.filter(
          (task) => !task.parentId || !page.tasks.some((other) => other.id === task.parentId),
        );
        const last = own[own.length - 1];
        update({
          data: merge(page),
          completed:
            own.length < COMPLETED_PAGE_SIZE || !last.completedAt
              ? "all"
              : { completedAt: last.completedAt, id: last.id },
        });
      }),
    searchCompleted: (query: string) =>
      read(async () => {
        const page = await repository.listCompleted({ query });
        update({ data: merge(page) });
        return page.tasks;
      }),
    loadRange: (range: TaskRange) =>
      read(async () => update({ data: merge(await repository.listRange(range)) })),
    renameTag: async (from: string, to: string | null) => {
      await enqueue(() => repository.renameTag(from, to));
      update({ undo: [] });
      await load();
    },
    openLink: (taskId: string, url: string) => enqueue(() => repository.openLink(taskId, url)),
    flush: async () => {
      while (pending.length > 0) await queue;
    },
  };
}
