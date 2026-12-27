import { formatClockMinute } from "./formatters";
import type { TimeFormat } from "./formatters";

export const REMINDER_LIMITS = { earliest: 28 * 24 * 60, latest: -24 * 60, count: 8 } as const;

export const TIMED_REMINDERS = [0, 5, 10, 15, 30, 60, 1440] as const;
export const ALL_DAY_REMINDERS = [-540, 900, 2340, 9540] as const;

const MINUTES_PER_DAY = 1440;

const UNITS = [
  { minutes: 10_080, name: "week" },
  { minutes: MINUTES_PER_DAY, name: "day" },
  { minutes: 60, name: "hour" },
  { minutes: 1, name: "minute" },
] as const;

export function isReminder(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) <= REMINDER_LIMITS.earliest &&
    (value as number) >= REMINDER_LIMITS.latest
  );
}

export function normalizeReminders(minutes: readonly number[]): number[] {
  return [...new Set(minutes)].sort((first, second) => first - second);
}

export function readReminders(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.every(isReminder)) return null;

  const reminders = normalizeReminders(value);

  return reminders.length <= REMINDER_LIMITS.count ? reminders : null;
}

export function areRemindersEqual(first: readonly number[], second: readonly number[]): boolean {
  return JSON.stringify(normalizeReminders(first)) === JSON.stringify(normalizeReminders(second));
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function splitDuration(minutes: number) {
  const unit = UNITS.find((item) => minutes > 0 && minutes % item.minutes === 0) ?? UNITS[3];

  return { amount: minutes / unit.minutes, unit };
}

function formatLead(minutes: number): string {
  const { amount, unit } = splitDuration(minutes);

  return plural(amount, unit.name);
}

export function formatReminder(minutes: number, allDay: boolean, timeFormat: TimeFormat): string {
  if (!allDay) {
    if (minutes === 0) return "At time of event";

    return minutes > 0 ? `${formatLead(minutes)} before` : `${formatLead(-minutes)} after start`;
  }

  const days = Math.ceil(minutes / MINUTES_PER_DAY);
  const time = formatClockMinute(days * MINUTES_PER_DAY - minutes, timeFormat);

  if (days === 0) return `On the day at ${time}`;

  return days > 0
    ? `${formatLead(days * MINUTES_PER_DAY)} before at ${time}`
    : `The day after at ${time}`;
}
