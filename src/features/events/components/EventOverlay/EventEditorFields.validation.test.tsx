import { cleanup, render, screen } from "@testing-library/react";

import { createRef } from "react";
import { afterEach, expect, it } from "vitest";

import { EventEditorFields } from "./EventEditorFields";

import { calendars, values } from "./EventEditorFields.testSupport";

afterEach(cleanup);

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
