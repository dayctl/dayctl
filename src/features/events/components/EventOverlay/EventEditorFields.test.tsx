import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_REPEAT } from "../../utils/recurrenceForm";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { Calendar } from "../../../calendars/calendar.types";
import { EventEditorFields } from "./EventEditorFields";
import type { EventFormValues } from "../../utils/eventForm";

afterEach(cleanup);

const calendars: Calendar[] = [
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

const values: EventFormValues = {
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
};

it("groups calendar names by storage and Google account without repeating email labels", async () => {
  const onChange = vi.fn();
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error=""
      disabled={false}
      calendars={calendars}
      repeatCalendars={calendars}
      calendarDisabled={false}
      onChange={onChange}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  const trigger = screen.getByRole("combobox", { name: "Calendar" });
  expect(trigger.textContent).toContain("Personal");
  expect(trigger.textContent).not.toContain("name@example.com");
  fireEvent.keyDown(trigger, { key: "Enter" });

  expect(await screen.findByRole("group", { name: "On my Mac" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "name@example.com" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "other@example.com" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "Work meetings" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "Birthdays" }).getAttribute("aria-disabled")).toBe(
    "true",
  );
  fireEvent.keyDown(screen.getByRole("option", { name: "Work meetings" }), { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("calendarId", "google-work");
});

it("keeps the calendar selector disabled while editing an event", () => {
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error=""
      disabled={false}
      calendars={calendars}
      calendarDisabled
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  expect(screen.getByRole("combobox", { name: "Calendar" }).hasAttribute("disabled")).toBe(true);
});

it("associates text validation errors with the matching editor field", () => {
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error="Event title is required."
      errorField="title"
      disabled={false}
      calendars={calendars}
      calendarDisabled={false}
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  const title = screen.getByLabelText("Event title");
  expect(title.getAttribute("aria-invalid")).toBe("true");
  expect(title.getAttribute("aria-describedby")).toBe("event-title-error");
  expect(screen.getByRole("alert").textContent).toBe("Event title is required.");
  expect(screen.getByLabelText("Starts date").getAttribute("aria-invalid")).toBeNull();
});

it("associates repeat validation with the Repeat control", () => {
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error="Choose how the event repeats."
      errorField="repeat"
      disabled={false}
      calendars={calendars}
      repeatCalendars={calendars}
      calendarDisabled={false}
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  const repeat = screen.getByRole("combobox", { name: "Repeat" });
  expect(repeat.getAttribute("aria-invalid")).toBe("true");
  expect(repeat.getAttribute("aria-describedby")).toBe("event-repeat-error");
});

it("wires both date fields to their matching values and locks all pickers", () => {
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error=""
      disabled={false}
      calendars={calendars}
      calendarDisabled={false}
      inputLocked
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  expect(screen.getByLabelText("Starts date").getAttribute("value")).toBe("07.12.2026");
  expect(screen.getByLabelText("Ends date").getAttribute("value")).toBe("07.12.2026");
  for (const label of ["Starts date", "Ends date", "Starts time", "Ends time"]) {
    expect(screen.getByLabelText(label).getAttribute("aria-readonly")).toBe("true");
  }

  expect(
    document.querySelector('[data-editor-field="startDate"] input[aria-label="Starts date"]'),
  ).toBeTruthy();
  expect(
    document.querySelector('[data-editor-field="endDate"] input[aria-label="Ends date"]'),
  ).toBeTruthy();
  expect(
    document.querySelector('[data-editor-field="startTime"] input[aria-label="Starts time"]'),
  ).toBeTruthy();
  expect(
    document.querySelector('[data-editor-field="endTime"] input[aria-label="Ends time"]'),
  ).toBeTruthy();
  expect(
    document.querySelector('[data-editor-field="calendar"] [aria-label="Calendar"]'),
  ).toBeTruthy();
});

it("offers CalDAV calendars under their account with one calendar icon", async () => {
  const caldav = (id: string, name: string, accessLevel: Calendar["accessLevel"]): Calendar => ({
    id,
    name,
    color: "#64748b",
    source: "caldav",
    accessLevel,
    visible: true,
    isDefault: false,
    accountId: "account-three",
    accountEmail: "user",
  });
  const view = render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error=""
      disabled={false}
      calendars={[
        ...calendars,
        caldav("dav-write", "TEST CALDAV", "writer"),
        caldav("dav-read", "Shared", "reader"),
      ]}
      calendarDisabled={false}
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  const trigger = screen.getByRole("combobox", { name: "Calendar" });
  const row = trigger.closest("[data-editor-field]")!.parentElement!.parentElement!;
  const icons = (element: Element) =>
    element.querySelectorAll(':scope > svg[class*="calendar"]').length;
  expect(icons(row)).toBe(1);
  expect(row.parentElement!.tagName).toBe("FIELDSET");
  expect(view.container.querySelectorAll('[data-editor-field="calendar"]')).toHaveLength(1);

  fireEvent.keyDown(trigger, { key: "Enter" });

  expect(await screen.findByRole("group", { name: "user" })).toBeTruthy();
  expect(
    screen.getByRole("option", { name: "TEST CALDAV" }).getAttribute("aria-disabled"),
  ).not.toBe("true");
  expect(screen.getByRole("option", { name: "Shared" }).getAttribute("aria-disabled")).toBe("true");
});

it("offers only local calendars as destinations when moving an existing event", () => {
  render(
    <EventEditorFields
      values={values}
      titleRef={createRef<HTMLInputElement>()}
      error=""
      disabled={false}
      calendars={calendars}
      calendarDisabled={false}
      movingFrom={calendars[0]}
      onChange={() => undefined}
      onToggleAllDay={() => undefined}
      onStartChange={() => undefined}
    />,
  );

  fireEvent.keyDown(screen.getByRole("combobox", { name: "Calendar" }), { key: "Enter" });
  expect(screen.getByRole("option", { name: "Personal" }).getAttribute("aria-disabled")).not.toBe(
    "true",
  );
  expect(screen.getByRole("option", { name: "Work meetings" }).getAttribute("aria-disabled")).toBe(
    "true",
  );
});
