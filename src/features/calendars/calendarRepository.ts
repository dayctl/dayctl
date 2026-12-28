import type { Calendar, CalendarUpdate } from "./calendar.types";

export interface CalendarRepository {
  subscribe?: (onChange: () => void) => Promise<() => void>;
  list(): Promise<Calendar[]>;
  createLocal(name: string, color: string): Promise<Calendar>;
  deleteLocal(id: string): Promise<void>;
  updateLocal(update: CalendarUpdate): Promise<Calendar>;
  updatePresentation(update: CalendarUpdate): Promise<Calendar>;
  discardInaccessible?: (id: string) => Promise<void>;
}
