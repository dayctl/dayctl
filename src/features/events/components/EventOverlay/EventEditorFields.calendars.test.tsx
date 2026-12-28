import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Calendar } from "../../../calendars/calendar.types";
import { EventEditorFields } from "./EventEditorFields";

import { calendars, values } from "./EventEditorFields.testSupport";

afterEach(cleanup);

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
  expect(screen.getByRole("option", { name: "Work meetings" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "Birthdays" })).toBeNull();
  fireEvent.click(screen.getByRole("option", { name: "Work meetings" }));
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
  expect(screen.queryByRole("option", { name: "Shared" })).toBeNull();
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
