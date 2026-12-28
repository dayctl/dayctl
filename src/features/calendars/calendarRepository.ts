import type {
  AccessChange,
  AccessRule,
  Calendar,
  CalendarGroupUpdate,
  CalendarPlacement,
  CalendarUpdate,
  UserCalendarGroup,
} from "./calendar.types";

export interface CalendarGroupRepository {
  list(): Promise<UserCalendarGroup[]>;
  create(name: string): Promise<UserCalendarGroup>;
  update(update: CalendarGroupUpdate): Promise<void>;
  reorder(ids: readonly string[]): Promise<void>;
  remove(id: string): Promise<void>;
  assign(calendarId: string, groupId: string | null): Promise<void>;
  place(placement: CalendarPlacement): Promise<void>;
}

export interface CalendarRepository {
  subscribe?: (onChange: () => void) => Promise<() => void>;
  list(): Promise<Calendar[]>;
  createLocal(name: string, color: string): Promise<Calendar>;
  deleteLocal(id: string): Promise<void>;
  updateLocal(update: CalendarUpdate): Promise<Calendar>;
  updatePresentation(update: CalendarUpdate): Promise<Calendar>;
  groups?: CalendarGroupRepository;
  access?: (id: string, change?: AccessChange) => Promise<AccessRule[]>;
  discardInaccessible?: (id: string) => Promise<void>;
}
