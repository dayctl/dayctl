import { createContext, useContext } from "react";

import type { Calendar } from "./calendar.types";
import {
  DEFAULT_CALENDAR_COLOR,
  DEFAULT_CALENDAR_ID,
  getCalendarColorStyle,
} from "./calendarColor";

export const CalendarColorContext = createContext<ReadonlyMap<string, string>>(new Map());

export const CalendarMetadataContext = createContext<ReadonlyMap<string, Calendar>>(new Map());

export function useCalendarColorStyle(calendarId?: string | null) {
  const colors = useContext(CalendarColorContext);

  return getCalendarColorStyle(
    colors.get(calendarId ?? DEFAULT_CALENDAR_ID) ?? DEFAULT_CALENDAR_COLOR,
  );
}

export function useCalendarMetadata(calendarId?: string | null) {
  const calendars = useContext(CalendarMetadataContext);

  return calendars.get(calendarId ?? DEFAULT_CALENDAR_ID);
}
