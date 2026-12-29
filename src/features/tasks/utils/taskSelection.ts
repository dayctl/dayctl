interface TaskSelection {
  cursor: string | null;
  index: number;
  anchor: string | null;
  picked: ReadonlySet<string>;
  visual: boolean;
}

export const EMPTY_TASK_SELECTION: TaskSelection = {
  cursor: null,
  index: 0,
  anchor: null,
  picked: new Set(),
  visual: false,
};

export function getCursor(ids: readonly string[], { cursor, index }: TaskSelection): string | null {
  if (cursor && ids.includes(cursor)) return cursor;

  return ids[Math.min(index, ids.length - 1)] ?? null;
}

export function getTargets(ids: readonly string[], selection: TaskSelection): readonly string[] {
  if (selection.picked.size > 0) {
    const picked = ids.filter((id) => selection.picked.has(id));
    if (picked.length > 0) return picked;
  }

  const cursor = getCursor(ids, selection);
  return cursor ? [cursor] : [];
}

export function placeCursor(
  ids: readonly string[],
  selection: TaskSelection,
  id: string,
  extend = selection.visual,
): TaskSelection {
  const index = Math.max(ids.indexOf(id), 0);
  if (!extend) return { ...EMPTY_TASK_SELECTION, cursor: id, index, anchor: id };

  const anchor = selection.anchor && ids.includes(selection.anchor) ? selection.anchor : id;
  const from = ids.indexOf(anchor);

  return {
    ...selection,
    cursor: id,
    index,
    anchor,
    picked: new Set(ids.slice(Math.min(from, index), Math.max(from, index) + 1)),
  };
}

export function stepCursor(
  ids: readonly string[],
  selection: TaskSelection,
  step: number,
  extend = selection.visual,
): TaskSelection {
  const cursor = getCursor(ids, selection);
  if (!cursor) return selection;

  const at = ids.indexOf(cursor);
  const next = ids[Math.min(Math.max(at + step, 0), ids.length - 1)];
  const from = selection.anchor ? selection : { ...selection, anchor: cursor };

  return placeCursor(ids, from, next, extend);
}

export function togglePicked(
  ids: readonly string[],
  selection: TaskSelection,
  id: string,
): TaskSelection {
  const picked = new Set(getTargets(ids, selection));
  if (!picked.delete(id)) picked.add(id);

  return { cursor: id, index: ids.indexOf(id), anchor: id, picked, visual: false };
}

export function pickAll(ids: readonly string[], selection: TaskSelection): TaskSelection {
  const cursor = getCursor(ids, selection);

  return {
    cursor,
    index: cursor ? ids.indexOf(cursor) : 0,
    anchor: ids[0] ?? null,
    picked: new Set(ids),
    visual: selection.visual,
  };
}

export function toggleVisual(ids: readonly string[], selection: TaskSelection): TaskSelection {
  const cursor = getCursor(ids, selection);
  if (!cursor) return selection;
  if (selection.visual) return placeCursor(ids, selection, cursor, false);

  return {
    cursor,
    index: ids.indexOf(cursor),
    anchor: cursor,
    picked: new Set([cursor]),
    visual: true,
  };
}
