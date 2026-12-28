import type { AccessChange, AccessRule, Calendar, CalendarUpdate } from "./calendar.types";

export interface CalendarRepository {
  subscribe?: (onChange: () => void) => Promise<() => void>;
  list(): Promise<Calendar[]>;
  createLocal(name: string, color: string): Promise<Calendar>;
  deleteLocal(id: string): Promise<void>;
  updateLocal(update: CalendarUpdate): Promise<Calendar>;
  updatePresentation(update: CalendarUpdate): Promise<Calendar>;
  access?: (id: string, change?: AccessChange) => Promise<AccessRule[]>;
  discardInaccessible?: (id: string) => Promise<void>;
}
