import { invoke } from "@tauri-apps/api/core";
import { subscribeToCalendarData } from "./calendarData";
import { toNativeIpcError } from "./nativeIpcError";
import type {
  AccessRule,
  Calendar,
  UserCalendarGroup,
} from "../../features/calendars/calendar.types";
import type { CalendarRepository } from "../../features/calendars/calendarRepository";

function call<T>(command: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  return invoke<T>(command, args).catch((reason: unknown) => {
    throw toNativeIpcError(reason, fallback);
  });
}

const GROUP_FAILURE = "Unable to change calendar groups.";

export const tauriCalendarRepository: CalendarRepository = {
  subscribe: subscribeToCalendarData,
  list: () => call<Calendar[]>("list_calendars", {}, "Unable to load calendars."),
  createLocal: (name, color) =>
    invoke<Calendar>("create_local_calendar", { input: { name, color } }),
  deleteLocal: (id) => invoke<void>("delete_local_calendar", { id }),
  updateLocal: (update) => invoke<Calendar>("update_local_calendar", { update }),
  updatePresentation: (update) => invoke<Calendar>("update_calendar_presentation", { update }),
  groups: {
    list: () => call<UserCalendarGroup[]>("list_calendar_groups", {}, "Unable to load groups."),
    create: (name) => call<UserCalendarGroup>("create_calendar_group", { name }, GROUP_FAILURE),
    update: (update) => call<void>("update_calendar_group", { update }, GROUP_FAILURE),
    reorder: (ids) => call<void>("reorder_calendar_groups", { ids }, GROUP_FAILURE),
    remove: (id) => call<void>("delete_calendar_group", { id }, GROUP_FAILURE),
    assign: (calendarId, groupId) =>
      call<void>("assign_calendar_group", { calendarId, groupId }, GROUP_FAILURE),
    place: ({ id, groupId, order }) =>
      call<void>("place_calendar", { calendarId: id, groupId, order }, GROUP_FAILURE),
  },
  access: (id, change) =>
    call<AccessRule[]>("calendar_access", { id, change }, "Unable to load who has access."),
  discardInaccessible: (id) =>
    call<void>("discard_inaccessible_calendar", { id }, "Unable to discard these changes."),
};
