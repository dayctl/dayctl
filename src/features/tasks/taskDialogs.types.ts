import type { TaskList } from "./task.types";

export type TaskListDialogState =
  | { mode: "create" }
  | { mode: "edit" | "delete"; list: TaskList }
  | { mode: "renameTag" | "removeTag"; tag: string };
