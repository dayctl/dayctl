import { useEffect, useMemo, useRef, useState } from "react";

import type { CommandId, CommandRegistry } from "../../commands/command.types";
import type { CalendarEvent } from "../../../features/events/event.types";
import type { SearchResult } from "../components/SearchDialog/searchDialog.types";
import type { SearchCalendar } from "../searchResultAdapters";

import { buildSearchResults } from "../searchResultAdapters";
import { SEARCHABLE_COMMANDS } from "../searchableCommands";

interface GlobalSearchOptions {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  open,
  onOpenChange,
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
  const selected = useRef(false);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open && !wasOpen.current) {
      selected.current = false;
      setQuery("");
      setNotice(null);
    }

    wasOpen.current = open;
  }, [open]);

  const results = useMemo(
    () =>
      open && !blocked
        ? buildSearchResults({
            events,
            calendars,
            commands,
            query,
            formatEventDate,
            shortcuts,
          })
        : [],
    [open, blocked, events, calendars, commands, query, formatEventDate, shortcuts],
  );

  function close() {
    onOpenChange(false);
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
      onOpenChange(true);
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
    close();
    onExecuteCommand(result.id);
    return [
      "event.create",
      "event.edit",
      "help.open",
      "settings.open",
      "keyboard.customize",
    ].includes(result.id);
  }

  return {
    open: open && !blocked,
    query,
    results,
    notice,
    onOpenChange: changeOpen,
    onQueryChange: setQuery,
    onSelect: select,
  };
}
