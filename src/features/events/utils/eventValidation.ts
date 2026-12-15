import type { CreateEventInput } from "../event.types";

import { isCalendarDate } from "../../../shared/calendarDate";
import { isIsoTimestamp } from "./eventDate";

export const EVENT_LIMITS = {
  title: 200,
  location: 500,
  description: 10_000,
} as const;

export interface EventTextRules {
  untitledAllowed?: boolean;

  instantAllowed?: boolean;

  previous?: { title?: string; location?: string; description?: string };
}

export class EventFieldValidationError extends Error {
  constructor(
    message: string,
    readonly field: "title" | "location" | "description" | "date",
  ) {
    super(message);
  }
}

export function validateEvent(
  input: CreateEventInput,
  { untitledAllowed = false, instantAllowed = false, previous }: EventTextRules = {},
): CreateEventInput {
  const title = input.title.trim();

  const location = input.location?.trim() ?? "";
  const description = input.description?.trim() ?? "";

  if (!title && !untitledAllowed) {
    throw new EventFieldValidationError("Event title is required.", "title");
  }

  const exceeds = (field: keyof typeof EVENT_LIMITS, value: string) =>
    value.length > EVENT_LIMITS[field] && value !== previous?.[field]?.trim();

  if (exceeds("title", title)) {
    throw new EventFieldValidationError("Event title cannot exceed 200 characters.", "title");
  }

  if (exceeds("location", location)) {
    throw new EventFieldValidationError("Location cannot exceed 500 characters.", "location");
  }

  if (exceeds("description", description)) {
    throw new EventFieldValidationError(
      "Description cannot exceed 10000 characters.",
      "description",
    );
  }

  const content = {
    title,
    ...(location ? { location } : {}),
    ...(description ? { description } : {}),
  };

  if (input.allDay) {
    if (!isCalendarDate(input.startsAt) || !isCalendarDate(input.endsAt)) {
      throw new EventFieldValidationError("Invalid calendar date.", "date");
    }

    if (input.endsAt <= input.startsAt) {
      throw new EventFieldValidationError("End date must be after start date.", "date");
    }

    return {
      calendarId: input.calendarId,
      ...content,
      allDay: true,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    };
  }

  if (!isIsoTimestamp(input.startsAt) || !isIsoTimestamp(input.endsAt)) {
    throw new EventFieldValidationError("Invalid event date or time.", "date");
  }

  const startsAt = Date.parse(input.startsAt);
  const endsAt = Date.parse(input.endsAt);

  if (endsAt < startsAt || (endsAt === startsAt && !instantAllowed)) {
    throw new EventFieldValidationError("End time must be after start time.", "date");
  }

  return {
    calendarId: input.calendarId,
    ...content,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
  };
}
