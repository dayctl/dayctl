const POSITION_STEP = 1024;

interface Positioned {
  position: number;
}

export function placeRecords<T extends Positioned>(
  siblings: readonly T[],
  moving: readonly T[],
  index: number,
): T[] {
  const before = siblings[index - 1]?.position ?? 0;
  const step =
    index >= siblings.length
      ? POSITION_STEP
      : Math.floor((siblings[index].position - before) / (moving.length + 1));

  if (step >= 1) {
    return moving.map((record, offset) => ({ ...record, position: before + step * (offset + 1) }));
  }

  const ordered = [...siblings.slice(0, index), ...moving, ...siblings.slice(index)];

  return ordered.map((record, order) => ({ ...record, position: (order + 1) * POSITION_STEP }));
}
