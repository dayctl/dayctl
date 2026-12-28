import type { RecurrenceEnd, RecurrenceFrequency, RecurrenceWeekday } from "../event.types";
import type { Calendar } from "../../calendars/calendar.types";
import { calendarDateToLocalDate, isCalendarDate } from "../../../shared/calendarDate";
import { addCalendarDays } from "./eventDate";

export type RepeatPreset = "none" | RecurrenceFrequency | "custom";
export type MonthlyChoice = "dayOfMonth" | "weekday" | "lastWeekday";

export interface RepeatFormValues {
  preset: RepeatPreset;
  frequency: RecurrenceFrequency;
  interval: string;
  weekdays: RecurrenceWeekday[];
  monthlyChoice: MonthlyChoice;
  endKind: RecurrenceEnd["kind"];
  endDate: string;
  count: string;
}

export const DEFAULT_REPEAT: RepeatFormValues = {
  preset: "none",
  frequency: "weekly",
  interval: "1",
  weekdays: [],
  monthlyChoice: "dayOfMonth",
  endKind: "never",
  endDate: "",
  count: "10",
};

export const WEEKDAYS: readonly RecurrenceWeekday[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const DEFAULT_END_OFFSET_DAYS = 30;

export function canCreateRecurrence(calendar: Calendar | undefined): boolean {
  return calendar !== undefined && ["owner", "writer"].includes(calendar.accessLevel);
}

export function weekdayOf(date: string): RecurrenceWeekday {
  return WEEKDAYS[(calendarDateToLocalDate(date).getDay() + 6) % 7];
}

export function weekdayPosition(date: string): { nth: number; last: boolean } {
  const day = calendarDateToLocalDate(date);

  return {
    nth: Math.ceil(day.getDate() / 7),
    last: addCalendarDays(date, 7).slice(0, 7) !== date.slice(0, 7),
  };
}

export function monthlyChoices(date: string): MonthlyChoice[] {
  if (!isCalendarDate(date)) return ["dayOfMonth"];

  const { nth, last } = weekdayPosition(date);

  return [
    "dayOfMonth",
    ...(nth <= 4 ? (["weekday"] as const) : []),
    ...(last ? (["lastWeekday"] as const) : []),
  ];
}

export function defaultEndDate(startDate: string): string {
  return isCalendarDate(startDate) ? addCalendarDays(startDate, DEFAULT_END_OFFSET_DAYS) : "";
}

export function normalizeRepeat(
  repeat: RepeatFormValues,
  previousDate: string,
  date: string,
): RepeatFormValues {
  if (!isCalendarDate(date) || repeat.preset === "none") return repeat;

  const followedStart =
    isCalendarDate(previousDate) &&
    repeat.weekdays.length === 1 &&
    repeat.weekdays[0] === weekdayOf(previousDate);

  return {
    ...repeat,
    weekdays: followedStart ? [weekdayOf(date)] : repeat.weekdays,
    monthlyChoice: monthlyChoices(date).includes(repeat.monthlyChoice)
      ? repeat.monthlyChoice
      : "dayOfMonth",
  };
}

export function chooseRepeatPreset(
  repeat: RepeatFormValues,
  preset: RepeatPreset,
  date: string,
): RepeatFormValues {
  return {
    ...repeat,
    preset,
    weekdays:
      repeat.weekdays.length > 0 || !isCalendarDate(date) ? repeat.weekdays : [weekdayOf(date)],
    endDate: repeat.endDate || defaultEndDate(date),
  };
}

export function isRepeatChanged(left: RepeatFormValues, right: RepeatFormValues): boolean {
  return JSON.stringify(left) !== JSON.stringify(right);
}
