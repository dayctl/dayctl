const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function createLocalDate(year: number, month: number, day: number): Date {
  const date = new Date(0);

  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0, 0);

  return date;
}

export function isCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const daysInMonth =
    month === 2
      ? year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
        ? 29
        : 28
      : [4, 6, 9, 11].includes(month)
        ? 30
        : 31;

  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth;
}

export function calendarDateToLocalDate(value: string): Date {
  if (!isCalendarDate(value)) {
    throw new Error("Invalid calendar date.");
  }

  const [year, month, day] = value.split("-").map(Number);
  return createLocalDate(year, month - 1, day);
}

export function getToday(): Date {
  const now = new Date();

  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: Date, amount: number): Date {
  const result = new Date(date);

  result.setDate(result.getDate() + amount);

  return result;
}

export function startOfMonth(date: Date): Date {
  return createLocalDate(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return createLocalDate(date.getFullYear(), date.getMonth() + 1, 0);
}

export function isSameDay(first: Date, second: Date): boolean {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function isSameMonth(first: Date, second: Date): boolean {
  return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth();
}

export function addMonths(date: Date, amount: number): Date {
  const target = createLocalDate(date.getFullYear(), date.getMonth() + amount, 1);

  target.setDate(Math.min(date.getDate(), endOfMonth(target).getDate()));

  return target;
}

export type WeekStart = 0 | 1;

export function startOfWeek(date: Date, weekStart: WeekStart = 1): Date {
  return addDays(date, -((date.getDay() - weekStart + 7) % 7));
}

export function getMonthDays(date: Date, weekStart: WeekStart = 1): Date[] {
  const firstDay = startOfWeek(startOfMonth(date), weekStart);

  return Array.from({ length: 42 }, (_, index) => addDays(firstDay, index));
}

export function getMonthGridDays(date: Date, weekStart: WeekStart = 1): Date[] {
  const firstDay = startOfMonth(date);
  const lastDay = endOfMonth(date);
  const gridStart = startOfWeek(firstDay, weekStart);
  const gridEnd = addDays(startOfWeek(lastDay, weekStart), 6);
  const days: Date[] = [];

  for (let current = gridStart; current <= gridEnd; current = addDays(current, 1)) {
    days.push(current);
  }

  return days;
}

export function getDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}
