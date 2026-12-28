import { isCalendarDate } from "../../../shared/calendarDate";
import type { RecurrenceConfig, RecurrenceEnd } from "../event.types";
import { defaultEndDate, DEFAULT_REPEAT, weekdayOf, weekdayPosition } from "./recurrenceForm";
import type { MonthlyChoice, RepeatFormValues } from "./recurrenceForm";

const MAX_INTERVAL = 999;
export const MAX_COUNT = 999;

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
