import type { Dispatch, SetStateAction } from "react";

import { useMemo } from "react";

import { formatSequence } from "../../../app/keyboard/sequenceFormat";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import { useGlobalSearch } from "../../../app/search/hooks/useGlobalSearch";
import type { SearchMode } from "../../../app/search/components/SearchDialog/searchDialog.types";
import type { CommandId } from "../../../app/commands/command.types";
import type { CalendarEventActions } from "./useCalendarEventActions";
import type { useCalendarCommands } from "./useCalendarCommands";
import type { useEventLibrary } from "../../events/hooks/useEventLibrary";
import type { useCalendars } from "../../calendars/useCalendars";
import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import { getEventStart } from "../../events/utils/eventRange";
import { formatSearchEventDate } from "../utils/formatSearchEventDate";
import { useCalendarApplicationCommands } from "./useCalendarApplicationCommands";

interface CalendarScreenSearchOptions {
  mode: SearchMode | null;
  setMode: Dispatch<SetStateAction<SearchMode | null>>;
  blocked: boolean;
  isResizing: () => boolean;
  keyboard: ReturnType<typeof useCalendarCommands>;
  actions: CalendarEventActions;
  library: ReturnType<typeof useEventLibrary>;
  calendars: ReturnType<typeof useCalendars>;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  run: (id: CommandId) => void;
  dismissSettings: () => boolean;
}

export function useCalendarScreenSearch(options: CalendarScreenSearchOptions) {
  const { mode, setMode, blocked, isResizing, keyboard, actions, library, calendars, run } =
    options;
  const application = useCalendarApplicationCommands(
    (id) => {
      if (id === "search.open" || id === "palette.open") {
        if (!blocked && !isResizing()) setMode(id === "search.open" ? "search" : "palette");
        return;
      }
      run(id);
    },
    (id) => id === "settings.open" && options.dismissSettings(),
  );
  const { bindings } = useKeymap();
  const shortcuts = useMemo(() => {
    const map: Record<string, string> = {};

    for (const binding of bindings) {
      map[binding.command] ??= formatSequence(binding.keys.join(" "));
    }

    return map;
  }, [bindings]);
  const search = useGlobalSearch({
    shortcuts,
    mode,
    onModeChange: setMode,
    events: library.events,
    calendars: calendars.calendars,
    commands: {
      ...keyboard.commands,
      ...application.commands,
      "search.open": { label: "Search events", execute: () => setMode("search") },
    },
    blocked,
    formatEventDate: (event) =>
      formatSearchEventDate(event, options.dateFormat, options.timeFormat),
    onSelectEvent: (event) => actions.showEvent(event, getEventStart(event)),
    onExecuteCommand: application.dispatch,
  });
  return search;
}
