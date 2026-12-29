import { useMemo, useRef, useState } from "react";

import type { CommandAliases } from "../../commands/commandAliases";
import { getUnavailableReason } from "../../commands/commandArguments";
import { getCommandDefinition } from "../../commands/commandCatalog";
import { getFrequentCommands, recordCommand } from "../../commands/commandUsage";
import type { CommandId, CommandRegistry } from "../../commands/command.types";
import type { CalendarEvent } from "../../../features/events/event.types";
import type {
  CommandSearchResult,
  SearchMode,
  SearchRequest,
  SearchResult,
} from "../components/SearchDialog/searchDialog.types";
import type { SearchCalendar, SearchTasks } from "../searchResultAdapters";

import { buildCommandOptions } from "../paletteResults";
import { buildSearchResults } from "../searchResultAdapters";

const FOCUS_TRANSFER: ReadonlySet<CommandId> = new Set([
  "search.open",
  "commandLine.open",
  "event.create",
  "event.open",
  "event.edit",
  "event.duplicate",
  "event.delete",
  "event.paste",
  "event.focus",
  "help.open",
  "settings.open",
  "keyboard.customize",
]);

interface GlobalSearchOptions {
  request: SearchRequest | null;
  onRequestChange: (request: SearchRequest | null) => void;
  events: readonly CalendarEvent[];
  calendars: readonly SearchCalendar[];
  commands: CommandRegistry;
  blocked: boolean;
  formatEventDate: (event: CalendarEvent) => string;
  shortcuts?: Readonly<Record<string, string>>;
  aliases?: CommandAliases;
  searchTasks?: SearchTasks;
  onSelectTask?: (id: string) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onExecuteCommand: (id: CommandId, argument?: string) => void;
}

export function useGlobalSearch({
  request,
  onRequestChange,
  events,
  calendars,
  commands,
  blocked,
  formatEventDate,
  shortcuts,
  aliases,
  searchTasks,
  onSelectTask,
  onSelectEvent,
  onExecuteCommand,
}: GlobalSearchOptions) {
  const [shown, setShown] = useState<SearchRequest | null>(null);
  const [mode, setMode] = useState<SearchMode>("search");
  const [query, setQuery] = useState("");
  const [step, setStep] = useState<CommandId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recent, setRecent] = useState<readonly CommandId[]>([]);
  const selected = useRef<SearchRequest | null>(null);
  const open = request !== null && !blocked;

  if (request !== shown) {
    setShown(request);

    if (request) {
      setMode(request.mode);
      setQuery(request.query ?? "");
      setStep(request.command ?? null);
      setNotice(null);
      setRecent(getFrequentCommands());
    }
  }

  const { results, message } = useMemo(() => {
    if (!open) return { results: [], message: null };
    if (step) return buildCommandOptions(commands, step, query);

    return {
      message: null,
      results: buildSearchResults({
        events,
        calendars,
        commands,
        query,
        mode,
        recent,
        aliases,
        formatEventDate,
        shortcuts,
        searchTasks,
      }),
    };
  }, [
    open,
    step,
    events,
    calendars,
    commands,
    query,
    mode,
    recent,
    aliases,
    formatEventDate,
    shortcuts,
    searchTasks,
  ]);

  function changeStep(next: CommandId | null) {
    setStep(next);
    setQuery("");
    setNotice(null);
  }

  function finish() {
    selected.current = request;
    onRequestChange(null);
  }

  function selectEvent(id: string): boolean {
    const event = events.find((item) => item.id === id);
    const calendar = calendars.find((item) => item.id === (event?.calendarId ?? "local-personal"));

    if (!event || !calendar || calendar.accessLevel === "freeBusyReader") {
      setNotice("This event is no longer available.");
      return false;
    }

    finish();
    onSelectEvent(event);

    return true;
  }

  function selectCommand({ id, argument, nested }: CommandSearchResult): boolean {
    const reason = getUnavailableReason(
      Object.prototype.hasOwnProperty.call(commands, id) ? commands[id] : undefined,
    );

    if (reason) {
      setNotice(reason);
      return false;
    }

    if (nested) {
      changeStep(id);
      return false;
    }

    finish();
    recordCommand(id);
    onExecuteCommand(id, argument);

    return FOCUS_TRANSFER.has(id);
  }

  function select(result: SearchResult): boolean {
    if (!open || selected.current === request) return false;

    if (result.kind === "task") {
      finish();
      onSelectTask?.(result.id);
      return true;
    }

    return result.kind === "event" ? selectEvent(result.id) : selectCommand(result);
  }

  const definition = step && getCommandDefinition(step);

  return {
    open,
    mode,
    query,
    results,
    step: definition && { label: definition.label, prompt: definition.argument?.prompt ?? "" },
    notice: notice ?? message,
    onBack: step && step !== request?.command ? () => changeStep(null) : undefined,
    onOpenChange: (next: boolean) => {
      if (!next) onRequestChange(null);
    },
    onQueryChange: (next: string) => {
      setQuery(next);
      setNotice(null);
    },
    onSelect: select,
  };
}
