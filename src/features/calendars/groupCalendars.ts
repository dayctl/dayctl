import { normalizeSearchText } from "../../app/search/searchText";
import type { Calendar } from "./calendar.types";
import { getSourceLabel } from "./calendarProviders";

export interface CalendarGroup {
  id: string;
  label: string;
  provider: string;
  account: string | null;
  source: Calendar["source"];
  calendars: Calendar[];
}

export function getAccountGroupId({ source, accountId }: Calendar): string {
  return source === "local" ? "local" : `${source}:${accountId ?? "unknown"}`;
}

export function groupCalendars(calendars: readonly Calendar[]): CalendarGroup[] {
  const groups = new Map<string, CalendarGroup>();

  for (const calendar of calendars) {
    const { source } = calendar;
    const id = getAccountGroupId(calendar);
    const existing = groups.get(id);

    if (existing) {
      existing.calendars.push(calendar);
      continue;
    }

    const provider = getSourceLabel(source);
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

export function filterCalendarGroups(calendars: readonly Calendar[], query: string) {
  const wanted = normalizeSearchText(query);

  return groupCalendars(calendars)
    .map((group) => ({
      ...group,
      calendars: group.calendars.filter(({ name }) =>
        normalizeSearchText(`${name} ${group.provider} ${group.account ?? ""}`).includes(wanted),
      ),
    }))
    .filter((group) => group.calendars.length > 0);
}

export function findCalendarByLetter(
  calendars: readonly Calendar[],
  after: number,
  letter: string,
) {
  const key = normalizeSearchText(letter);

  return [...calendars.slice(after + 1), ...calendars].find(({ name }) =>
    normalizeSearchText(name).startsWith(key),
  );
}
