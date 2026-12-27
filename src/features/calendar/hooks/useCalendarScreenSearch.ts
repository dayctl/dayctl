import { useApplicationCommands } from "../../../app/commands/useApplicationCommands";
import { useGlobalSearch } from "../../../app/search/hooks/useGlobalSearch";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import type { CalendarEventActions } from "./useCalendarEventActions";
import type { useCalendarCommands } from "./useCalendarCommands";
import type { useEventLibrary } from "../../events/hooks/useEventLibrary";
import type { useCalendars } from "../../calendars/useCalendars";
import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import { getEventStart } from "../../events/utils/eventRange";
import { formatSearchEventDate } from "../utils/formatSearchEventDate";

interface CalendarScreenSearchOptions {
  request: SearchRequest | null;
  onRequestChange: (request: SearchRequest | null) => void;
  blocked: boolean;
  keyboard: ReturnType<typeof useCalendarCommands>;
  actions: CalendarEventActions;
  library: ReturnType<typeof useEventLibrary>;
  calendars: ReturnType<typeof useCalendars>;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  dismissSettings: () => boolean;
}

export function useCalendarScreenSearch({
  request,
  onRequestChange,
  blocked,
  keyboard,
  actions,
  library,
  calendars,
  dateFormat,
  timeFormat,
  dismissSettings,
}: CalendarScreenSearchOptions) {
  const dispatch = useApplicationCommands(
    keyboard.run,
    (id) => id === "settings.open" && dismissSettings(),
  );

  return useGlobalSearch({
    shortcuts: keyboard.keymap.shortcuts,
    aliases: keyboard.keymap.aliases,
    request,
    onRequestChange,
    events: library.events,
    calendars: calendars.calendars,
    commands: keyboard.commands,
    blocked,
    formatEventDate: (event) => formatSearchEventDate(event, dateFormat, timeFormat),
    onSelectEvent: (event) => actions.showEvent(event, getEventStart(event)),
    onExecuteCommand: (id, argument) => dispatch(id, undefined, argument),
  });
}
