import { invoke } from "@tauri-apps/api/core";
import { toNativeIpcError } from "./nativeIpcError";
import type { TaskPage } from "../../features/tasks/task.types";
import type { TaskRepository } from "../../features/tasks/taskRepository";

function call<T>(command: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  return invoke<T>(command, args).catch((reason: unknown) => {
    throw toNativeIpcError(reason, fallback);
  });
}

const LOAD_FAILURE = "Unable to load tasks.";
const SAVE_FAILURE = "Unable to save this change.";

export const tauriTaskRepository: TaskRepository = {
  listOpen: () => call<TaskPage>("list_tasks", {}, LOAD_FAILURE),
  listCompleted: ({ query, before }) =>
    call<TaskPage>("list_completed_tasks", { query, before }, LOAD_FAILURE),
  listRange: (range) => call<TaskPage>("list_task_range", { range }, LOAD_FAILURE),
  change: (change) => call<void>("change_tasks", { change }, SAVE_FAILURE),
  renameTag: (from, to) => call<void>("rename_task_tag", { from, to }, SAVE_FAILURE),
  openLink: (taskId, url) =>
    call<void>("open_task_link", { taskId, url }, "Unable to open this link."),
};
