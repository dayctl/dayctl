interface EventContent {
  calendarId?: string;
  title: string;
  description?: string;
  location?: string;
}

export interface TimedEventInput extends EventContent {
  allDay?: false;
  startsAt: string;
  endsAt: string;
}

export interface AllDayEventInput extends EventContent {
  allDay: true;
  startsAt: string;
  endsAt: string;
}

export type CreateEventInput = TimedEventInput | AllDayEventInput;

export type UpdateEventInput = CreateEventInput;

export interface RecurringOccurrence {
  seriesId: string;
  originalStart: string;
  modified: boolean;
}

export type CalendarEvent = CreateEventInput & {
  id: string;
  calendarId?: string;
  occurrence?: RecurringOccurrence;
};

export interface EventDateWindow {
  startDate: string;
  endDate: string;
}

export interface EventRange extends EventDateWindow {
  timeZone: string;
}

export interface RangeFailure {
  seriesId: string;
  calendarId: string;
  kind: "invalid" | "unsupported" | "limit";
  message: string;
}

export interface EventRangeResult {
  events: CalendarEvent[];
  failures: RangeFailure[];
}
