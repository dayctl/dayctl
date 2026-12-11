import type { Calendar } from "./calendar.types";

export interface CalendarGroup {
  id: string;
  label: string;
  source: Calendar["source"];
  calendars: Calendar[];
}

export function groupCalendars(calendars: readonly Calendar[]): CalendarGroup[] {
  const groups = new Map<string, CalendarGroup>();

  for (const calendar of calendars) {
    const local = calendar.source === "local";

    const id = local ? "local" : `${calendar.source}:${calendar.accountId ?? "unknown"}`;

    const providerName = calendar.source === "google" ? "Google" : "CalDAV";
    const label = local ? "On my Mac" : calendar.accountEmail || providerName;

    const existing = groups.get(id);

    if (existing) {
      existing.calendars.push(calendar);
      continue;
    }

    groups.set(id, {
      id,
      label,
      source: calendar.source,
      calendars: [calendar],
    });
  }

  return [...groups.values()].sort((a, b) => {
    if (a.source !== b.source) {
      return a.source === "local" ? -1 : 1;
    }

    return a.label.localeCompare(b.label);
  });
}
