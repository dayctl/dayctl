import type { CompletedQuery, TaskChange, TaskPage, TaskRange } from "./task.types";

export const COMPLETED_PAGE_SIZE = 100;

export interface TaskRepository {
  listOpen(): Promise<TaskPage>;
  listCompleted(query: CompletedQuery): Promise<TaskPage>;
  listRange(range: TaskRange): Promise<TaskPage>;
  change(change: TaskChange): Promise<void>;
  renameTag(from: string, to: string | null): Promise<void>;
  openLink(taskId: string, url: string): Promise<void>;
}
