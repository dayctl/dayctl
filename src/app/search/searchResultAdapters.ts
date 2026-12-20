import type { CommandId, CommandRegistry } from "../commands/command.types";
import type { CalendarEvent } from "../../features/events/event.types";
import type { Calendar } from "../../features/calendars/calendar.types";

import type {
  CommandSearchResult,
  EventSearchResult,
  SearchMode,
} from "./components/SearchDialog/searchDialog.types";

import { searchCommands } from "./searchCommands";
import { searchEvents } from "../../features/events/search/searchEvents";
import { SYNC_STATE_LABELS } from "../../features/events/utils/syncState";
import { formatEventTitle } from "../../shared/formatters";

export type SearchCalendar = Pick<
  Calendar,
  "id" | "name" | "color" | "visible" | "accessLevel" | "source" | "accountEmail"
>;

const COMMAND_LIMIT = 50;

interface SearchResultOptions {
  events: readonly CalendarEvent[];
  calendars: readonly SearchCalendar[];
  commands: CommandRegistry;
  query: string;
  mode: SearchMode;
  recent?: readonly CommandId[];
  formatEventDate: (event: CalendarEvent) => string;
  shortcuts?: Readonly<Record<string, string>>;
}

export function buildSearchResults({
  events,
  calendars,
  commands,
  query,
  mode,
  recent = [],
  formatEventDate,
  shortcuts,
}: SearchResultOptions) {
  if (mode === "palette") return buildCommandResults(commands, query, recent, shortcuts);

  const calendarMap = new Map(calendars.map((calendar) => [calendar.id, calendar]));
  const nameCounts = new Map<string, number>();
  for (const calendar of calendars) {
    nameCounts.set(calendar.name, (nameCounts.get(calendar.name) ?? 0) + 1);
  }

  const availableEvents = events.filter((event) => {
    const calendar = calendarMap.get(event.calendarId ?? "local-personal");

    return calendar !== undefined && calendar.accessLevel !== "freeBusyReader";
  });

  return searchEvents(availableEvents, query).map(({ item }): EventSearchResult => {
    const calendar = calendarMap.get(item.calendarId ?? "local-personal");

    return {
      kind: "event",
      id: item.id,
      title: formatEventTitle(item.title),
      subtitle: [
        formatEventDate(item),
        item.syncState && SYNC_STATE_LABELS[item.syncState],
        calendar?.name,
        calendar && (nameCounts.get(calendar.name) ?? 0) > 1
          ? calendar.source === "local"
            ? "On my Mac"
            : calendar.accountEmail || (calendar.source === "google" ? "Google" : "CalDAV")
          : undefined,
        calendar && !calendar.visible ? "Hidden calendar" : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      color: calendar?.color,
    };
  });
}

function buildCommandResults(
  commands: CommandRegistry,
  query: string,
  recent: readonly CommandId[],
  shortcuts?: Readonly<Record<string, string>>,
): CommandSearchResult[] {
  const results = searchCommands(commands, query, COMMAND_LIMIT).map(
    ({ item }): CommandSearchResult => ({
      kind: "command",
      id: item.id,
      title: item.label,
      group: !query.trim() && recent.includes(item.id) ? "Recent" : item.group,
      shortcut: shortcuts?.[item.id],
    }),
  );
  const groups = [...new Set(results.map((result) => result.group))].sort(
    (left, right) => Number(right === "Recent") - Number(left === "Recent"),
  );

  return groups.flatMap((group) => results.filter((result) => result.group === group));
}
