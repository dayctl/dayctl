import type { Calendar, CalendarProvider } from "./calendar.types";

interface ProviderText {
  name: string;
  service: string;
  place: string;
  lockedEvent: string;
}

const LOCKED = "This event can only be changed in the calendar it comes from.";

export const PROVIDER_TEXT: Readonly<Record<CalendarProvider, ProviderText>> = {
  google: {
    name: "Google",
    service: "Google Calendar",
    place: "in Google",
    lockedEvent: "Google doesn’t allow editing this event.",
  },
  caldav: {
    name: "CalDAV",
    service: "the calendar server",
    place: "on the server",
    lockedEvent:
      "Invitations and floating-time events can only be changed in another calendar app.",
  },
  outlook: { name: "Outlook", service: "Outlook", place: "in Outlook", lockedEvent: LOCKED },
  ics: {
    name: "Subscription",
    service: "the calendar server",
    place: "on the server",
    lockedEvent: LOCKED,
  },
};

export function getSourceLabel(source: Calendar["source"]): string {
  return source === "local" ? "On my Mac" : PROVIDER_TEXT[source].name;
}
