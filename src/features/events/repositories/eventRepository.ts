import type {
  CalendarEvent,
  CreateEventInput,
  EventRange,
  EventRangeResult,
  UpdateEventInput,
} from "../event.types";

export interface EventRepository {
  subscribe?: (onChange: () => void) => Promise<() => void>;
  list: () => Promise<CalendarEvent[]>;
  listRange: (range: EventRange) => Promise<EventRangeResult>;
  create: (input: CreateEventInput) => Promise<CalendarEvent>;
  update: (id: string, input: UpdateEventInput) => Promise<CalendarEvent>;
  delete: (id: string) => Promise<void>;
}

export class EventRangeTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventRangeTooLargeError";
  }
}
