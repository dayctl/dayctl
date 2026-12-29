import { useMemo } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { createDateCommand } from "../../calendar/utils/calendarDateCommand";
import type { DateChoices } from "../utils/taskTokens";

export function useTaskDates(today: string): DateChoices {
  const { dateFormat: format, timeFormat } = usePreferences().preferences;
  const weekStart = useWeekStart();

  return useMemo(() => {
    const { options, resolve } = createDateCommand(
      {
        today: calendarDateToLocalDate(today),
        format,
        timeFormat,
        weekStart,
        locale: navigator.language,
      },
      () => {},
    );

    return (query) => {
      const text = query.trim().toLowerCase();
      const result = text ? resolve?.(text) : undefined;
      if (result?.ok) {
        return [{ value: result.value, label: result.description ?? text, input: text }];
      }

      return (options?.(text) ?? []).filter(({ label }) => label.toLowerCase().startsWith(text));
    };
  }, [today, format, timeFormat, weekStart]);
}
