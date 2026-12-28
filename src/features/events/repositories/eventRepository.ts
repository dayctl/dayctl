import type {
  CalendarEvent,
  CreateEventInput,
  CreatedSeries,
  CreateSeriesInput,
  DeleteOccurrenceInput,
  SeriesMutationResult,
  UpdateOccurrenceInput,
  EventRange,
  EventRangeResult,
  ReminderChange,
  UpdateEventInput,
} from "../event.types";

export type InvitationResponse = "accepted" | "tentative" | "declined";

export interface InvitationPerson {
  name: string | null;
  email: string | null;
  me: boolean;
}

export interface Invitation {
  organizer: InvitationPerson | null;
  attendees: (InvitationPerson & { response: string; optional: boolean })[];
  meetingUrl: string | null;
  response: string | null;
  stored: { response: InvitationResponse; status: "pending" | "outdated" | "failed" } | null;
  canRespond: boolean;
  notificationOptional: boolean;
  repeats: boolean;
}

export interface InvitationAnswer {
  response: InvitationResponse;
  notify: boolean;
  wholeSeries: boolean;
}

export interface InvitationRepository {
  get: (eventId: string) => Promise<Invitation | null>;
  respond: (eventId: string, answer: InvitationAnswer) => Promise<Invitation>;
  withdraw: (eventId: string) => Promise<void>;
  openMeeting: (eventId: string) => Promise<void>;
}

export interface EventRepository {
  invitations?: InvitationRepository;
  subscribe?: (onChange: () => void) => Promise<() => void>;
  list: () => Promise<CalendarEvent[]>;
  listRange: (range: EventRange) => Promise<EventRangeResult>;
  create: (input: CreateEventInput, reminders?: ReminderChange) => Promise<CalendarEvent>;
  createSeries?: (input: CreateSeriesInput) => Promise<CreatedSeries>;

  repeatEvent?: (id: string, input: CreateSeriesInput) => Promise<CreatedSeries>;
  updateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>;
  deleteOccurrence?: (input: DeleteOccurrenceInput) => Promise<SeriesMutationResult>;
  update: (
    id: string,
    input: UpdateEventInput,
    reminders?: ReminderChange,
  ) => Promise<CalendarEvent>;
  delete: (id: string) => Promise<void>;
}

export class EventRangeTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventRangeTooLargeError";
  }
}
