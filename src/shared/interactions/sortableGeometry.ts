export interface SortableSlot {
  top: number;
  height: number;
}

export function sortableTarget(
  slots: readonly SortableSlot[],
  from: number,
  pointer: number,
): number {
  let target = from;

  slots.forEach((slot, index) => {
    const middle = slot.top + slot.height / 2;
    if (index > from && pointer > middle) target = index;
    if (index < from && pointer < middle) target = Math.min(target, index);
  });

  return target;
}

export function sortableShifts(slots: readonly SortableSlot[], from: number, to: number) {
  const source = slots[from];
  const gap = slots.length > 1 ? slots[1].top - slots[0].top - slots[0].height : 0;
  const step = source.height + gap;
  const destination = slots[to];

  return {
    items: slots.map((_, index) => {
      if (index > from && index <= to) return -step;
      if (index < from && index >= to) return step;
      return 0;
    }),
    source:
      to > from
        ? destination.top + destination.height - source.height - source.top
        : destination.top - source.top,
  };
}

export function autoscrollStep(pointer: number, start: number, end: number, edge = 36): number {
  const speed = (distance: number) => Math.ceil((Math.min(edge, distance) / edge) * 12);

  if (pointer < start + edge) return -speed(start + edge - pointer);
  if (pointer > end - edge) return speed(pointer - (end - edge));
  return 0;
}
