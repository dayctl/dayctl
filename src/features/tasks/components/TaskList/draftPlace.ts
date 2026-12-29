import type { TaskIndex } from "../../utils/taskIndex";

export function getDraftPlace(
  ids: readonly string[],
  index: TaskIndex,
  parentId: string | null,
  after: string | null,
): string | null {
  const place = after && ids.includes(after) ? after : null;
  if (parentId) return place === parentId ? getLastChild(index, ids, parentId) : place;
  if (!place) return null;

  const top = index.data.tasks.get(place)?.parentId ?? place;
  return getLastChild(index, ids, top);
}

function getLastChild({ children }: TaskIndex, ids: readonly string[], parentId: string): string {
  const shown = (children.get(parentId) ?? []).filter(({ id }) => ids.includes(id));

  return shown[shown.length - 1]?.id ?? parentId;
}
