import { isCalendarDate } from "../../shared/calendarDate";

export const SESSION_STORAGE_KEY = "yellowey.session.v1";
const SESSION_VERSION = 1;

export function loadSessionDate(): string | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? "null");

    if (typeof data !== "object" || data === null) {
      return null;
    }

    const { version, selectedDate } = data as Record<string, unknown>;

    return version === SESSION_VERSION &&
      typeof selectedDate === "string" &&
      isCalendarDate(selectedDate)
      ? selectedDate
      : null;
  } catch {
    return null;
  }
}

export function saveSessionDate(selectedDate: string): void {
  try {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ version: SESSION_VERSION, selectedDate }),
    );
  } catch {
    return;
  }
}
