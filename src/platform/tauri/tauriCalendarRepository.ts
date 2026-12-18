import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Calendar } from "../../features/calendars/calendar.types";
import type { CalendarRepository } from "../../features/calendars/calendarRepository";

export const tauriCalendarRepository: CalendarRepository = {
  subscribe: (onChange) => listen<void>("dayctl://calendar-data-changed", () => onChange()),
  list: () => invoke<Calendar[]>("list_calendars").catch(toCalendarError),
  createLocal: (name, color) =>
    invoke<Calendar>("create_local_calendar", { input: { name, color } }),
  deleteLocal: (id) => invoke<void>("delete_local_calendar", { id }),
  updateLocal: (update) => invoke<Calendar>("update_local_calendar", { update }),
  updatePresentation: (update) => invoke<Calendar>("update_calendar_presentation", { update }),
};

function toCalendarError(error: unknown): never {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : "Unable to load calendars.";
  throw new Error(message);
}
