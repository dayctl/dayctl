import type {
  RecurrenceConfig,
  RecurrenceEnd,
  RecurrenceFrequency,
  RecurrenceWeekday,
} from "../event.types";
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

const MAX_INTERVAL = 999;
const MAX_COUNT = 999;
const DEFAULT_END_OFFSET_DAYS = 30;

export function canCreateRecurrence(calendar: Calendar | undefined): boolean {
  return (
    (calendar?.source === "local" || calendar?.source === "google") &&
    ["owner", "writer"].includes(calendar.accessLevel)
  );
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

function wholeNumber(text: string, max: number, message: string): number {
  const value = Number(text.trim());

  if (!/^\d+$/.test(text.trim()) || value < 1 || value > max) {
    throw new Error(message);
  }

  return value;
}

function endOf(repeat: RepeatFormValues, startDate: string): RecurrenceEnd {
  if (repeat.endKind === "afterCount") {
    return {
      kind: "afterCount",
      count: wholeNumber(repeat.count, MAX_COUNT, "Enter a number of repeats from 1 to 999."),
    };
  }

  if (repeat.endKind === "onDate") {
    if (!isCalendarDate(repeat.endDate)) throw new Error("Enter a valid repeat end date.");
    if (repeat.endDate < startDate)
      throw new Error("The repeat end date cannot be before the start.");

    return { kind: "onDate", date: repeat.endDate };
  }

  return { kind: "never" };
}

function monthlyOf(choice: MonthlyChoice, startDate: string): RecurrenceConfig["monthly"] {
  if (choice === "dayOfMonth") return { kind: "dayOfMonth" };

  return {
    kind: "weekdayPosition",
    position: choice === "lastWeekday" ? -1 : weekdayPosition(startDate).nth,
  };
}

export function repeatToConfig(
  repeat: RepeatFormValues,
  startDate: string,
): RecurrenceConfig | null {
  if (repeat.preset === "none") return null;

  const custom = repeat.preset === "custom";
  const frequency = repeat.preset === "custom" ? repeat.frequency : repeat.preset;
  const interval = custom
    ? wholeNumber(repeat.interval, MAX_INTERVAL, "Enter a repeat interval from 1 to 999.")
    : 1;
  const end = endOf(repeat, startDate);

  if (frequency === "weekly") {
    const chosen = custom && repeat.weekdays.length > 0 ? repeat.weekdays : [weekdayOf(startDate)];

    return { frequency, interval, weekdays: [...chosen], end };
  }

  if (frequency === "monthly") {
    return {
      frequency,
      interval,
      monthly: monthlyOf(custom ? repeat.monthlyChoice : "dayOfMonth", startDate),
      end,
    };
  }

  return { frequency, interval, end };
}

function isPreset(config: RecurrenceConfig, startDate: string): boolean {
  if (config.interval !== 1) return false;
  if (config.frequency === "weekly") {
    return config.weekdays?.length === 1 && config.weekdays[0] === weekdayOf(startDate);
  }

  return config.frequency !== "monthly" || config.monthly?.kind === "dayOfMonth";
}

export function configToRepeat(config: RecurrenceConfig, startDate: string): RepeatFormValues {
  const { monthly } = config;

  return {
    preset: isPreset(config, startDate) ? config.frequency : "custom",
    frequency: config.frequency,
    interval: String(config.interval),
    weekdays: [...(config.weekdays ?? [])],
    monthlyChoice:
      monthly?.kind === "weekdayPosition"
        ? monthly.position === -1
          ? "lastWeekday"
          : "weekday"
        : "dayOfMonth",
    endKind: config.end.kind,
    endDate: config.end.kind === "onDate" ? config.end.date : defaultEndDate(startDate),
    count: config.end.kind === "afterCount" ? String(config.end.count) : DEFAULT_REPEAT.count,
  };
}

export function isRepeatChanged(left: RepeatFormValues, right: RepeatFormValues): boolean {
  return JSON.stringify(left) !== JSON.stringify(right);
}
