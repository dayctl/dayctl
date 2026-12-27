import type { Calendar } from "./calendar.types";

export interface CalendarGroup {
  id: string;
  label: string;
  provider: string;
  account: string | null;
  source: Calendar["source"];
  calendars: Calendar[];
}

const PROVIDER_LABELS: Readonly<Record<Calendar["source"], string>> = {
  local: "On my Mac",
  google: "Google",
  caldav: "CalDAV",
};

export function groupCalendars(calendars: readonly Calendar[]): CalendarGroup[] {
  const groups = new Map<string, CalendarGroup>();

  for (const calendar of calendars) {
    const { source } = calendar;
    const id = source === "local" ? "local" : `${source}:${calendar.accountId ?? "unknown"}`;
    const existing = groups.get(id);

    if (existing) {
      existing.calendars.push(calendar);
      continue;
    }

    const provider = PROVIDER_LABELS[source];
    const account = source === "local" ? null : calendar.accountEmail || null;

    groups.set(id, {
      id,
      label: account ?? provider,
      provider,
      account,
      source,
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
