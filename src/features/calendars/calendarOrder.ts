import type { Calendar, CalendarPlacement } from "./calendar.types";

function sharesList(a: Calendar, b: Calendar): boolean {
  if (a.groupId || b.groupId) return a.groupId === b.groupId;
  return a.source === b.source && a.accountId === b.accountId;
}

export function placeCalendar(
  calendars: readonly Calendar[],
  id: string,
  groupId: string | null,
  before: string | null,
): CalendarPlacement | null {
  const calendar = calendars.find((item) => item.id === id);
  if (!calendar) return null;

  const rest = calendars.filter((item) => item.id !== id);
  const moved = { ...calendar, groupId };
  const list = rest.filter((item) => sharesList(item, moved));
  const next = before
    ? rest.findIndex((item) => item.id === before)
    : rest.indexOf(list[list.length - 1]) + 1;
  const index = next < 0 || (!before && list.length === 0) ? rest.length : next;
  const order = [...rest.slice(0, index), moved, ...rest.slice(index)].map((item) => item.id);
  const unchanged =
    (calendar.groupId ?? null) === groupId &&
    order.every((item, position) => item === calendars[position].id);

  return unchanged ? null : { id, groupId, order };
}

export function stepCalendar(
  calendars: readonly Calendar[],
  id: string,
  step: -1 | 1,
): CalendarPlacement | null {
  const calendar = calendars.find((item) => item.id === id);
  if (!calendar) return null;

  const list = calendars.filter((item) => sharesList(item, calendar));
  const target = list.indexOf(calendar) + step;
  if (target < 0 || target >= list.length) return null;

  const before = step < 0 ? list[target].id : (list[target + 1]?.id ?? null);
  return placeCalendar(calendars, id, calendar.groupId ?? null, before);
}

export function applyPlacement(
  calendars: readonly Calendar[],
  { id, groupId, order }: CalendarPlacement,
): Calendar[] {
  const position = (calendar: Calendar) => {
    const index = order.indexOf(calendar.id);
    return index < 0 ? order.length : index;
  };

  return calendars
    .map((calendar) => (calendar.id === id ? { ...calendar, groupId } : calendar))
    .sort((a, b) => position(a) - position(b));
}

export function describePlacement(
  calendars: readonly Calendar[],
  placement: CalendarPlacement,
  groupName?: string,
): string {
  const placed = applyPlacement(calendars, placement);
  const calendar = placed.find((item) => item.id === placement.id);
  if (!calendar) return "";

  const list = placed.filter((item) => sharesList(item, calendar));
  const place = `position ${list.indexOf(calendar) + 1} of ${list.length}`;
  return `${calendar.name} moved to ${place}${groupName ? ` in ${groupName}` : ""}`;
}
