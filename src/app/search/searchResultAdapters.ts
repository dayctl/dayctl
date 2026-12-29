import type { CommandAliases } from "../commands/commandAliases";
import type { CommandId, CommandRegistry } from "../commands/command.types";
import type { CalendarEvent } from "../../features/events/event.types";
import type { Calendar } from "../../features/calendars/calendar.types";

import type {
  EventSearchResult,
  SearchMode,
  SearchResult,
} from "./components/SearchDialog/searchDialog.types";

import { buildPaletteResults, groupResults } from "./paletteResults";
import type { RankedResult } from "./paletteResults";
import { isCalendarShown } from "../../features/calendars/calendarLabels";
import { getSourceLabel } from "../../features/calendars/calendarProviders";
import { searchEvents } from "../../features/events/search/searchEvents";
import { SYNC_STATE_LABELS } from "../../features/events/utils/syncState";
import { formatEventTitle } from "../../shared/formatters";

export type SearchCalendar = Pick<
  Calendar,
  "id" | "name" | "color" | "visible" | "accessLevel" | "source" | "accountEmail"
>;

export type SearchTasks = (query: string, limit: number) => RankedResult[];

const TASK_LIMIT = 50;

interface SearchResultOptions {
  events: readonly CalendarEvent[];
  calendars: readonly SearchCalendar[];
  commands: CommandRegistry;
  query: string;
  mode: SearchMode;
  recent?: readonly CommandId[];
  aliases?: CommandAliases;
  formatEventDate: (event: CalendarEvent) => string;
  shortcuts?: Readonly<Record<string, string>>;
  searchTasks?: SearchTasks;
}

export function buildSearchResults({
  events,
  calendars,
  commands,
  query,
  mode,
  recent = [],
  aliases,
  formatEventDate,
  shortcuts,
  searchTasks = () => [],
}: SearchResultOptions): SearchResult[] {
  if (mode === "palette") {
    return buildPaletteResults({
      commands,
      query,
      recent,
      aliases,
      shortcuts,
      searchItems: (text, limit) => [
        ...findEvents({ events, calendars, query: text, formatEventDate }).slice(0, limit),
        ...searchTasks(text, limit),
      ],
    });
  }

  const found = [
    ...findEvents({ events, calendars, query, formatEventDate }),
    ...searchTasks(query, TASK_LIMIT),
  ];

  return groupResults(
    found.sort((first, second) => second.score - first.score).map(({ result }) => result),
  );
}

function findEvents({
  events,
  calendars,
  query,
  formatEventDate,
}: Pick<SearchResultOptions, "events" | "calendars" | "query" | "formatEventDate">): {
  score: number;
  result: EventSearchResult;
}[] {
  const calendarMap = new Map(calendars.map((calendar) => [calendar.id, calendar]));
  const nameCounts = new Map<string, number>();
  for (const calendar of calendars) {
    nameCounts.set(calendar.name, (nameCounts.get(calendar.name) ?? 0) + 1);
  }

  const availableEvents = events.filter((event) => {
    const calendar = calendarMap.get(event.calendarId ?? "local-personal");

    return calendar !== undefined && calendar.accessLevel !== "freeBusyReader";
  });

  return searchEvents(availableEvents, query).map(({ item, score }) => {
    const calendar = calendarMap.get(item.calendarId ?? "local-personal");

    const result: EventSearchResult = {
      kind: "event",
      id: item.id,
      title: formatEventTitle(item.title),
      subtitle: [
        formatEventDate(item),
        item.syncState && SYNC_STATE_LABELS[item.syncState],
        calendar?.name,
        calendar && (nameCounts.get(calendar.name) ?? 0) > 1
          ? (calendar.source !== "local" && calendar.accountEmail) ||
            getSourceLabel(calendar.source)
          : undefined,
        calendar && !isCalendarShown(calendar) ? "Hidden calendar" : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      color: calendar?.color,
    };

    return { score, result };
  });
}
