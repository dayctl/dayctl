import type { CommandRegistry } from "../commands/command.types";
import type { CalendarEvent } from "../../features/events/event.types";
import type { Calendar } from "../../features/calendars/calendar.types";

import type {
  CommandSearchResult,
  EventSearchResult,
} from "./components/SearchDialog/searchDialog.types";

import { searchCommands } from "./searchCommands";
import { searchEvents } from "../../features/events/search/searchEvents";
import { SYNC_STATE_LABELS } from "../../features/events/utils/syncState";
import { formatEventTitle } from "../../shared/formatters";

export type SearchCalendar = Pick<
  Calendar,
  "id" | "name" | "color" | "visible" | "accessLevel" | "source" | "accountEmail"
>;

interface SearchResultOptions {
  events: readonly CalendarEvent[];
  calendars: readonly SearchCalendar[];
  commands: CommandRegistry;
  query: string;
  formatEventDate: (event: CalendarEvent) => string;
  shortcuts?: Readonly<Record<string, string>>;
}

export function buildSearchResults({
  events,
  calendars,
  commands,
  query,
  formatEventDate,
  shortcuts,
}: SearchResultOptions) {
  const calendarMap = new Map(calendars.map((calendar) => [calendar.id, calendar]));
  const nameCounts = new Map<string, number>();
  for (const calendar of calendars) {
    nameCounts.set(calendar.name, (nameCounts.get(calendar.name) ?? 0) + 1);
  }

  const availableEvents = events.filter((event) => {
    const calendar = calendarMap.get(event.calendarId ?? "local-personal");

    return calendar !== undefined && calendar.accessLevel !== "freeBusyReader";
  });

  const eventResults: EventSearchResult[] = searchEvents(availableEvents, query).map(({ item }) => {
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

  const commandResults: CommandSearchResult[] = searchCommands(commands, query).map(({ item }) => ({
    kind: "command",
    id: item.id,
    title: item.label,
    shortcut: shortcuts?.[item.id],
  }));

  return [...eventResults, ...commandResults];
}
