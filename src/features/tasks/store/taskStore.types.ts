import type { CompletedCursor, TaskChange, TaskData } from "../task.types";

interface TaskFailure {
  message: string;
  changes: readonly { change: TaskChange; label: string }[];
}

export interface TaskUndo {
  label: string;
  change: TaskChange;
}

export interface TaskSnapshot {
  data: TaskData;
  status: "idle" | "loading" | "ready" | "failed";
  loadError: string | null;
  failure: TaskFailure | null;
  saving: boolean;
  completed: CompletedCursor | "none" | "all";
  undo: readonly TaskUndo[];
}
