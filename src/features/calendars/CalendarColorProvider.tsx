import { useMemo } from "react";
import type { ReactNode } from "react";

import type { Calendar } from "./calendar.types";
import { normalizeCalendarColor } from "./calendarColor";
import { CalendarColorContext, CalendarMetadataContext } from "./calendarColorContext";

interface CalendarColorProviderProps {
  calendars: readonly Calendar[];
  extraColors?: ReadonlyMap<string, string>;
  children: ReactNode;
}

export function CalendarColorProvider({
  calendars,
  extraColors,
  children,
}: CalendarColorProviderProps) {
  const colors = useMemo(
    () =>
      new Map([
        ...(extraColors ?? []),
        ...calendars.map(
          (calendar) => [calendar.id, normalizeCalendarColor(calendar.color)] as const,
        ),
      ]),
    [calendars, extraColors],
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
