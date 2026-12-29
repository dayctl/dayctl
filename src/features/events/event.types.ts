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

export interface ReminderChange {
  minutes: readonly number[];
  remindersOnly?: boolean;
}

export type CreateEventInput = TimedEventInput | AllDayEventInput;

export type UpdateEventInput = CreateEventInput;

export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";

export type RecurrenceWeekday =
  "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export type MonthlyPattern = { kind: "dayOfMonth" } | { kind: "weekdayPosition"; position: number };

export type RecurrenceEnd =
  { kind: "never" } | { kind: "onDate"; date: string } | { kind: "afterCount"; count: number };

export interface RecurrenceConfig {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays?: RecurrenceWeekday[];
  monthly?: MonthlyPattern;
  end: RecurrenceEnd;
}

export interface CreateSeriesInput {
  event: CreateEventInput & { calendarId: string };
  timeZone: string;
  recurrence: RecurrenceConfig;
  reminders?: ReminderChange;
}

export interface CreatedSeries {
  seriesId: string;
  calendarId: string;
}

export type MutationScope = "occurrence" | "following" | "series";

export interface OccurrenceTarget {
  seriesId: string;
  originalStart: string;
  revision: string;
}

export interface UpdateOccurrenceInput {
  target: OccurrenceTarget;
  scope: MutationScope;
  event: CreateEventInput;
  timeZone: string;
  recurrence?: RecurrenceConfig;
  discardConfirmation?: string;
  reminders?: ReminderChange;
}

export interface DeleteOccurrenceInput {
  target: OccurrenceTarget;
  scope: MutationScope;
}

export interface SeriesMutationResult {
  seriesId: string;
  createdSeriesId?: string;
  deleted: boolean;
  removedExceptions: number;
  revision: string;
  originalStart: string;
}

export interface RecurringOccurrence {
  seriesId: string;
  originalStart: string;
  revision: string;
  modified: boolean;
  recurrence?: RecurrenceConfig;
  pending?: boolean;
  seriesOnly?: boolean;
}

export type EventSyncState = "pending" | "syncing" | "failed" | "conflict";

export type CalendarEvent = CreateEventInput & {
  id: string;
  calendarId?: string;
  occurrence?: RecurringOccurrence;
  task?: { id: string; completed: boolean };
  readOnly?: boolean;
  syncState?: EventSyncState;
  movingTo?: string;
  reminders?: readonly number[];
  remindersSynced?: boolean;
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
