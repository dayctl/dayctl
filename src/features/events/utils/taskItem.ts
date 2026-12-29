type TaskItemKind = "block" | "due" | "new";

const TASK_ITEM_ID = /^task-(block|due|new):(.+)$/;

export function createTaskItemId(kind: TaskItemKind, id: string): string {
  return `task-${kind}:${id}`;
}

export function parseTaskItemId(itemId: string): { kind: TaskItemKind; id: string } | null {
  const match = TASK_ITEM_ID.exec(itemId);

  return match && { kind: match[1] as TaskItemKind, id: match[2] };
}
