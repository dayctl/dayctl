import type { Dispatch, SetStateAction } from "react";

import { useMemo } from "react";

import { formatSequence } from "../../../app/keyboard/sequenceFormat";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import { useGlobalSearch } from "../../../app/search/hooks/useGlobalSearch";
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
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  blocked: boolean;
  isResizing: () => boolean;
  keyboard: ReturnType<typeof useCalendarCommands>;
  actions: CalendarEventActions;
  library: ReturnType<typeof useEventLibrary>;
  calendars: ReturnType<typeof useCalendars>;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  run: (id: CommandId) => void;
}

export function useCalendarScreenSearch(options: CalendarScreenSearchOptions) {
  const { open, setOpen, blocked, isResizing, keyboard, actions, library, calendars, run } =
    options;
  const application = useCalendarApplicationCommands((id) => {
    if (id === "search.open") {
      if (!blocked && !isResizing()) setOpen(true);
      return;
    }
    run(id);
  });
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
    open,
    onOpenChange: setOpen,
    events: library.events,
    calendars: calendars.calendars,
    commands: { ...keyboard.commands, ...application.commands },
    blocked,
    formatEventDate: (event) =>
      formatSearchEventDate(event, options.dateFormat, options.timeFormat),
    onSelectEvent: (event) => actions.showEvent(event, getEventStart(event)),
    onExecuteCommand: application.dispatch,
  });
  return search;
}
