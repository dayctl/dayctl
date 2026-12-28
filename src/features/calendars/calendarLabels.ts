import type { Calendar } from "./calendar.types";
import { groupCalendars } from "./groupCalendars";

export function isWritableCalendar({ accessLevel }: Pick<Calendar, "accessLevel">): boolean {
  return accessLevel === "owner" || accessLevel === "writer";
}

export function isCalendarShown({
  visible,
  groupVisible,
}: Pick<Calendar, "visible" | "groupVisible">): boolean {
  return visible && groupVisible !== false;
}

export function getCalendarLabels(calendars: readonly Calendar[]): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  const used = new Map<string, number>();
  const count = (name: string) => calendars.filter((calendar) => calendar.name === name).length;

  for (const group of groupCalendars(calendars)) {
    for (const { id, name } of group.calendars) {
      const label = count(name) > 1 ? `${name} (${group.label})` : name;
      const repeated = (used.get(label) ?? 0) + 1;

      used.set(label, repeated);
      labels.set(id, repeated > 1 ? `${label} ${repeated}` : label);
    }
  }

  return labels;
}
