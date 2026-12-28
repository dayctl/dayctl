import { invoke } from "@tauri-apps/api/core";
import { subscribeToCalendarData } from "./calendarData";
import { toNativeIpcError } from "./nativeIpcError";
import type { AccessRule, Calendar } from "../../features/calendars/calendar.types";
import type { CalendarRepository } from "../../features/calendars/calendarRepository";

function call<T>(command: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  return invoke<T>(command, args).catch((reason: unknown) => {
    throw toNativeIpcError(reason, fallback);
  });
}

export const tauriCalendarRepository: CalendarRepository = {
  subscribe: subscribeToCalendarData,
  list: () => call<Calendar[]>("list_calendars", {}, "Unable to load calendars."),
  createLocal: (name, color) =>
    invoke<Calendar>("create_local_calendar", { input: { name, color } }),
  deleteLocal: (id) => invoke<void>("delete_local_calendar", { id }),
  updateLocal: (update) => invoke<Calendar>("update_local_calendar", { update }),
  updatePresentation: (update) => invoke<Calendar>("update_calendar_presentation", { update }),
  access: (id, change) =>
    call<AccessRule[]>("calendar_access", { id, change }, "Unable to load who has access."),
  discardInaccessible: (id) =>
    call<void>("discard_inaccessible_calendar", { id }, "Unable to discard these changes."),
};
