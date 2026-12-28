import type { CommandRegistry } from "../../../app/commands/command.types";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import type { useCalendarCursor } from "../hooks/useCalendarCursor";
import type { useCalendarNavigation } from "../hooks/useCalendarNavigation";
import { createDateCommand } from "./calendarDateCommand";
import type { DateCommandContext } from "./calendarDateCommand";
import { getMinuteOfDay } from "./timeGridLayout";

interface TimeCommandContext {
  navigation: ReturnType<typeof useCalendarNavigation>;
  cursor: Pick<ReturnType<typeof useCalendarCursor>, "setMinute">;
  dates: DateCommandContext;
  visibleHours: { fullDay: boolean; startHour: number; endHour: number };
  expand: () => void;
}

export function createCalendarTimeCommands({
  navigation,
  cursor,
  dates,
  visibleHours,
  expand,
}: TimeCommandContext): CommandRegistry {
  return {
    "calendar.today": {
      execute: () => {
        navigation.commands["calendar.today"]?.execute();
        cursor.setMinute(getMinuteOfDay(new Date()));
      },
    },
    "calendar.goto": createDateCommand(dates, ({ date, minute }) => {
      navigation.setSelectedDate(date);

      if (minute === undefined) return;
      if (
        !visibleHours.fullDay &&
        (minute < visibleHours.startHour * 60 || minute >= visibleHours.endHour * 60)
      ) {
        expand();
      }
      cursor.setMinute(minute);
    }),
  };
}

export function createSearchCommands({
  enabled,
  openSearch,
}: {
  enabled: boolean;
  openSearch: (request: SearchRequest) => void;
}): CommandRegistry {
  const search = { enabled, unavailable: "Finish the current action first." };

  return {
    "search.open": {
      ...search,
      resolve: (text) => ({ ok: true, value: text, description: `Search for “${text}”` }),
      execute: (_, query) => openSearch({ mode: "search", query }),
    },
    "palette.open": { ...search, execute: () => openSearch({ mode: "palette" }) },
  };
}
