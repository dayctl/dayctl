import type { FixtureBridge } from "../browser/overlapBridge";

export interface TaskLibrarySize {
  open: number;
  completed: number;
  blocks: number;
}

export function installTaskLibrary({ open, completed, blocks }: TaskLibrarySize) {
  const { handlers } = (window as unknown as { fixture: FixtureBridge }).fixture;
  const id = (kind: number, index: number) =>
    `00000000-0000-4000-800${kind}-${String(index).padStart(12, "0")}`;
  const stamp = (day: number, hour: number) => new Date(2026, 0, day, hour).toISOString();
  const makeTask = (index: number, completedAt: string | null) => ({
    id: id(completedAt ? 1 : 0, index),
    listId: index % 4 === 0 ? null : id(2, index % 12),
    parentId: null,
    title: `Fixture task ${index}`,
    notes: index % 10 === 0 ? "A paragraph of notes with **detail**. ".repeat(100) : "",
    priority: index % 4,
    dueDate: index % 6 === 0 ? `2026-01-${String((index % 28) + 1).padStart(2, "0")}` : null,
    scheduledDate: null,
    someday: false,
    estimateMinutes: null,
    tags: index % 3 === 0 ? [`tag-${index % 20}`] : [],
    position: (index + 1) * 1024,
    completedAt,
    completedWithParent: false,
    createdAt: stamp(1, 8),
    updatedAt: stamp(1, 8),
  });
  const lists = Array.from({ length: 12 }, (_, index) => ({
    id: id(2, index),
    name: `List ${index}`,
    color: "#336699",
    icon: "list",
    position: index,
  }));
  const openTasks = Array.from({ length: open }, (_, index) => makeTask(index, null));
  const completedTasks = Array.from({ length: completed }, (_, index) =>
    makeTask(index, stamp(1 + (index % 4), 9)),
  );
  const timeBlocks = Array.from({ length: blocks }, (_, index) => {
    const start = new Date(2026, 0, 1 + (index % 365), 8 + (index % 9));

    return {
      id: id(3, index),
      taskId: openTasks[index % 1000].id,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 1_800_000).toISOString(),
    };
  });

  Object.assign(handlers, {
    list_tasks: () => ({ lists, tasks: openTasks, blocks: timeBlocks }),
    list_completed_tasks: () => ({ lists: [], tasks: completedTasks.slice(0, 200), blocks: [] }),
    list_task_range: () => ({ lists: [], tasks: [], blocks: [] }),
    change_tasks: () => null,
  });
}
