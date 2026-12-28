import { DEFAULT_REPEAT } from "../../utils/recurrenceForm";

import type { Calendar } from "../../../calendars/calendar.types";

import type { EventFormValues } from "../../utils/eventForm";

export const calendars: Calendar[] = [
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
  {
    id: "google-work",
    name: "Work meetings",
    color: "#336699",
    source: "google",
    accessLevel: "writer",
    visible: true,
    isDefault: false,
    accountId: "account-one",
    accountEmail: "name@example.com",
  },
  {
    id: "google-readonly",
    name: "Birthdays",
    color: "#cc8833",
    source: "google",
    accessLevel: "reader",
    visible: true,
    isDefault: false,
    accountId: "account-two",
    accountEmail: "other@example.com",
  },
];

export const values: EventFormValues = {
  calendarId: "local-personal",
  title: "Planning",
  allDay: false,
  date: "2026-12-07",
  startTime: "09:00",
  endDate: "2026-12-07",
  endTime: "10:00",
  location: "",
  description: "",
  repeat: DEFAULT_REPEAT,
  reminders: [],
  remindersSynced: false,
};
