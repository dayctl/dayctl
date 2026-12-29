export type TaskPriority = 0 | 1 | 2 | 3;

export interface Task {
  id: string;
  listId: string | null;
  parentId: string | null;
  title: string;
  notes: string;
  priority: TaskPriority;
  dueDate: string | null;
  scheduledDate: string | null;
  someday: boolean;
  estimateMinutes: number | null;
  tags: readonly string[];
  position: number;
  completedAt: string | null;
  completedWithParent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskTimeBlock {
  id: string;
  taskId: string;
  startsAt: string;
  endsAt: string;
}

export interface TaskList {
  id: string;
  name: string;
  color: string;
  icon: string;
  position: number;
}

export interface TaskPage {
  lists: readonly TaskList[];
  tasks: readonly Task[];
  blocks: readonly TaskTimeBlock[];
}

export interface TaskChange extends Partial<TaskPage> {
  removedLists?: readonly string[];
  removedTasks?: readonly string[];
  removedBlocks?: readonly string[];
}

export interface TaskData {
  lists: ReadonlyMap<string, TaskList>;
  tasks: ReadonlyMap<string, Task>;
  blocks: ReadonlyMap<string, TaskTimeBlock>;
}

export interface CompletedCursor {
  completedAt: string;
  id: string;
}

export interface CompletedQuery {
  query?: string;
  before?: CompletedCursor;
}

export interface TaskRange {
  startDate: string;
  endDate: string;
  timeZone: string;
}
