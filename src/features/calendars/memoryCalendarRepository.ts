import type { Calendar, UserCalendarGroup } from "./calendar.types";
import { applyPlacement } from "./calendarOrder";
import type { CalendarRepository } from "./calendarRepository";

export function createMemoryCalendarRepository(): CalendarRepository {
  let calendars: Calendar[] = [
    {
      id: "local-personal",
      name: "Personal",
      color: "#64748b",
      source: "local",
      accessLevel: "owner",
      visible: true,
      isDefault: true,
      accountId: null,
      accountEmail: null,
    },
  ];
  const listeners = new Set<() => void>();
  let groups: UserCalendarGroup[] = [];
  const changed = <T>(result: T): Promise<T> => {
    listeners.forEach((listener) => listener());
    return Promise.resolve(result);
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return Promise.resolve(() => void listeners.delete(listener));
    },
    list: () =>
      Promise.resolve(
        calendars.map((calendar) => ({
          ...calendar,
          groupVisible: groups.find(({ id }) => id === calendar.groupId)?.visible ?? true,
        })),
      ),
    groups: {
      list: () => Promise.resolve(groups.map((group) => ({ ...group }))),
      create: (name) => {
        const trimmed = name.trim();
        if (groups.some((group) => group.name.toLowerCase() === trimmed.toLowerCase())) {
          return Promise.reject(new Error("A group with this name already exists."));
        }
        const group = { id: crypto.randomUUID(), name: trimmed, collapsed: false, visible: true };
        groups.push(group);
        return changed({ ...group });
      },
      update: (update) => {
        groups = groups.map((group) => (group.id === update.id ? { ...group, ...update } : group));
        return changed(undefined);
      },
      reorder: (ids) => {
        groups = [...groups].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        return changed(undefined);
      },
      remove: (id) => {
        groups = groups.filter((group) => group.id !== id);
        calendars.forEach((calendar) => {
          if (calendar.groupId === id) calendar.groupId = null;
        });
        return changed(undefined);
      },
      assign: (calendarId, groupId) => {
        const calendar = calendars.find((item) => item.id === calendarId);
        if (calendar) calendar.groupId = groupId;
        return changed(undefined);
      },
      place: (placement) => {
        calendars = applyPlacement(calendars, placement);
        return changed(undefined);
      },
    },
    createLocal: (name, color) => {
      const calendar: Calendar = {
        id: crypto.randomUUID(),
        name,
        color,
        source: "local",
        accessLevel: "owner",
        visible: true,
        isDefault: false,
        accountId: null,
        accountEmail: null,
      };
      calendars.push(calendar);
      return changed({ ...calendar });
    },
    deleteLocal: (id) => {
      const index = calendars.findIndex((calendar) => calendar.id === id);
      if (index < 0) return Promise.reject(new Error("This calendar no longer exists."));
      if (calendars.filter((calendar) => calendar.source === "local").length < 2) {
        return Promise.reject(new Error("Keep at least one local calendar."));
      }
      const [removed] = calendars.splice(index, 1);
      if (removed?.isDefault) {
        calendars.forEach((calendar) => (calendar.isDefault = false));
        const fallback = calendars.find((calendar) => calendar.source === "local");
        if (fallback) fallback.isDefault = true;
      }
      return Promise.resolve();
    },
    updateLocal: async (update) => {
      const calendar = calendars.find((item) => item.id === update.id);
      if (!calendar) throw new Error("This calendar no longer exists.");
      if (update.isDefault) calendars.forEach((item) => (item.isDefault = false));
      Object.assign(calendar, update);
      return Promise.resolve({ ...calendar });
    },
    updatePresentation: async (update) => {
      const calendar = calendars.find((item) => item.id === update.id);
      if (!calendar) throw new Error("This calendar no longer exists.");
      Object.assign(calendar, update);
      return Promise.resolve({ ...calendar });
    },
  };
}
