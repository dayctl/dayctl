import { useMemo } from "react";
import type { ReactNode } from "react";

import type { Calendar } from "./calendar.types";
import { normalizeCalendarColor } from "./calendarColor";
import { CalendarColorContext, CalendarMetadataContext } from "./calendarColorContext";

interface CalendarColorProviderProps {
  calendars: readonly Calendar[];
  children: ReactNode;
}

export function CalendarColorProvider({ calendars, children }: CalendarColorProviderProps) {
  const colors = useMemo(
    () =>
      new Map(calendars.map((calendar) => [calendar.id, normalizeCalendarColor(calendar.color)])),
    [calendars],
  );

  const metadata = useMemo(
    () => new Map(calendars.map((calendar) => [calendar.id, calendar])),
    [calendars],
  );

  return (
    <CalendarColorContext.Provider value={colors}>
      <CalendarMetadataContext.Provider value={metadata}>
        {children}
      </CalendarMetadataContext.Provider>
    </CalendarColorContext.Provider>
  );
}
