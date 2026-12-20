import { useEffect, useMemo, useRef, useState } from "react";

import type { CommandId, CommandRegistry } from "../../commands/command.types";
import type { CalendarEvent } from "../../../features/events/event.types";
import type { SearchMode, SearchResult } from "../components/SearchDialog/searchDialog.types";
import type { SearchCalendar } from "../searchResultAdapters";

import { buildSearchResults } from "../searchResultAdapters";
import { SEARCHABLE_COMMANDS } from "../searchableCommands";

const RECENT_LIMIT = 4;

interface GlobalSearchOptions {
  mode: SearchMode | null;
  onModeChange: (mode: SearchMode | null) => void;
  events: readonly CalendarEvent[];
  calendars: readonly SearchCalendar[];
  commands: CommandRegistry;
  blocked: boolean;
  formatEventDate: (event: CalendarEvent) => string;
  shortcuts?: Readonly<Record<string, string>>;
  onSelectEvent: (event: CalendarEvent) => void;
  onExecuteCommand: (id: CommandId) => void;
}

export function useGlobalSearch({
  mode,
  onModeChange,
  events,
  calendars,
  commands,
  blocked,
  formatEventDate,
  shortcuts,
  onSelectEvent,
  onExecuteCommand,
}: GlobalSearchOptions) {
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [recent, setRecent] = useState<readonly CommandId[]>([]);
  const [shownMode, setShownMode] = useState<SearchMode>(mode ?? "search");
  const open = mode !== null;
  const selected = useRef(false);
  const previousMode = useRef(mode);

  if (mode && mode !== shownMode) setShownMode(mode);

  useEffect(() => {
    if (mode && mode !== previousMode.current) {
      selected.current = false;
      setQuery("");
      setNotice(null);
    }

    previousMode.current = mode;
  }, [mode]);

  const results = useMemo(
    () =>
      open && !blocked
        ? buildSearchResults({
            events,
            calendars,
            commands,
            query,
            mode: shownMode,
            recent,
            formatEventDate,
            shortcuts,
          })
        : [],
    [
      open,
      blocked,
      events,
      calendars,
      commands,
      query,
      shownMode,
      recent,
      formatEventDate,
      shortcuts,
    ],
  );

  function close() {
    onModeChange(null);
    setQuery("");
    setNotice(null);
  }

  function changeOpen(next: boolean) {
    if (!next) {
      close();
      return;
    }

    if (!blocked) {
      setQuery("");
      setNotice(null);
      selected.current = false;
      onModeChange(shownMode);
    }
  }

  function select(result: SearchResult): boolean {
    if (!open || blocked || selected.current) return false;

    if (result.kind === "event") {
      const event = events.find((item) => item.id === result.id);

      if (!event) {
        setNotice("This event is no longer available.");
        return false;
      }

      const calendar = calendars.find((item) => item.id === (event.calendarId ?? "local-personal"));

      if (!calendar || calendar.accessLevel === "freeBusyReader") {
        setNotice("This event is no longer available.");
        return false;
      }

      selected.current = true;
      close();
      onSelectEvent(event);
      return true;
    }

    const allowed = SEARCHABLE_COMMANDS.some((command) => command.id === result.id);

    if (!allowed || !Object.prototype.hasOwnProperty.call(commands, result.id)) {
      return false;
    }

    const command = commands[result.id];

    if (!command || command.enabled === false) {
      return false;
    }

    selected.current = true;
    setRecent((ids) => [result.id, ...ids.filter((id) => id !== result.id)].slice(0, RECENT_LIMIT));
    close();
    onExecuteCommand(result.id);
    return [
      "search.open",
      "event.create",
      "event.edit",
      "help.open",
      "settings.open",
      "keyboard.customize",
    ].includes(result.id);
  }

  return {
    open: open && !blocked,
    mode: shownMode,
    query,
    results,
    notice,
    onOpenChange: changeOpen,
    onQueryChange: setQuery,
    onSelect: select,
  };
}
