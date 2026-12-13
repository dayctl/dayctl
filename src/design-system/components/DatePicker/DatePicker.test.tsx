import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getDateKey, getToday } from "../../../shared/calendarDate";
import { DATE_FORMATS, formatCalendarDate } from "../../../shared/dateFormat";
import type { DateFormat } from "../../../shared/dateFormat";
import { DatePicker } from "./DatePicker";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function ControlledPicker({
  initialValue = "2026-12-04",
  minDate,
  maxDate,
  dateFormat,
  preserveDraftOnEscape = false,
}: {
  initialValue?: string;
  minDate?: string;
  maxDate?: string;
  dateFormat?: DateFormat;
  preserveDraftOnEscape?: boolean;
}) {
  const [value, setValue] = useState(initialValue);

  return (
    <>
      <DatePicker
        value={value}
        onChange={setValue}
        label="Starts date"
        minDate={minDate}
        maxDate={maxDate}
        dateFormat={dateFormat}
        preserveDraftOnEscape={preserveDraftOnEscape}
      />
      <output>{value}</output>
    </>
  );
}

function field() {
  return screen.getByRole<HTMLInputElement>("textbox", {
    name: "Starts date",
  });
}

function committed() {
  return document.querySelector("output")?.textContent;
}

async function openPicker() {
  const trigger = field();

  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });

  const dialog = await screen.findByRole("dialog", {
    name: "Starts date date picker",
  });

  return { trigger, dialog };
}

describe("DatePicker", () => {
  it("shows ISO week numbers beside calendar rows", async () => {
    render(<ControlledPicker />);

    const { dialog } = await openPicker();

    expect(
      [...dialog.querySelectorAll<HTMLElement>("[role=rowheader]")].map((cell) => cell.textContent),
    ).toEqual(["49", "50", "51", "52", "53", "01"]);
  });

  it("uses one tab stop and accepts the selected numeric format", () => {
    const { rerender } = render(<ControlledPicker />);

    expect(screen.getAllByRole("textbox", { name: "Starts date" })).toHaveLength(1);
    fireEvent.change(field(), { target: { value: "07.12.2026" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(committed()).toBe("2026-12-07");

    rerender(<ControlledPicker dateFormat="YYYY-MM-DD" />);
    fireEvent.change(field(), { target: { value: "2026-12-08" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(committed()).toBe("2026-12-08");
  });

  it("keeps incomplete or invalid input visible and blocks its commit", () => {
    render(<ControlledPicker />);
    fireEvent.change(field(), { target: { value: "31.02.2026" } });

    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().checkValidity()).toBe(false);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(committed()).toBe("2026-12-04");
    expect(field().value).toBe("31.02.2026");

    fireEvent.change(field(), { target: { value: "07.12." } });
    expect(field().value).toBe("07.12.");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("04.12.2026");
  });

  it("can preserve invalid input when Escape belongs to the containing editor", () => {
    render(<ControlledPicker preserveDraftOnEscape />);
    fireEvent.change(field(), { target: { value: "31.02.2026" } });

    const escaped = fireEvent.keyDown(field(), { key: "Escape" });

    expect(escaped).toBe(true);
    expect(field().value).toBe("31.02.2026");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().checkValidity()).toBe(false);
    expect(committed()).toBe("2026-12-04");
  });

  it("does not steal focus from an outside control when dismissed", async () => {
    render(
      <>
        <ControlledPicker />
        <button type="button">Outside</button>
      </>,
    );
    const { dialog } = await openPicker();
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    fireEvent.pointerDown(outside);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: dialog.getAttribute("aria-label")! })).toBeNull(),
    );
    expect(document.activeElement).toBe(outside);
  });

  it.each([
    ["Tab", false, "Next"],
    ["Tab", true, "Previous"],
  ])("preserves focus movement for %s (shift=%s)", async (_key, shift, label) => {
    render(
      <>
        <button type="button">Previous</button>
        <ControlledPicker />
        <button type="button">Next</button>
      </>,
    );
    const { dialog } = await openPicker();
    const target = screen.getByRole("button", { name: label });

    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: shift });
    target.focus();
    fireEvent.focus(target);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(target);
  });

  it("keeps the heading variant as one non-editable tab stop", () => {
    render(
      <DatePicker
        value="2026-12-04"
        onChange={() => undefined}
        label="Calendar date"
        variant="heading"
      />,
    );
    expect(screen.getAllByRole("button", { name: "Calendar date" })).toHaveLength(1);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens without changing the value and returns focus after Escape", async () => {
    render(<ControlledPicker />);

    const { trigger, dialog } = await openPicker();
    expect(screen.getByText("2026-12-04").textContent).toBe("2026-12-04");
    expect(dialog.textContent).toContain("December");

    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toBe(document.activeElement);
    expect(screen.getByText("2026-12-04").textContent).toBe("2026-12-04");
  });

  it("selects a day and restores focus to its trigger", async () => {
    render(<ControlledPicker />);
    const { trigger } = await openPicker();

    fireEvent.click(screen.getByRole("button", { name: "Saturday, 05.12.2026" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("2026-12-05").textContent).toBe("2026-12-05");
    expect(trigger).toBe(document.activeElement);
  });

  it("jumps directly by year and month and supports leap-day selection", async () => {
    render(<ControlledPicker />);
    await openPicker();

    fireEvent.click(screen.getByRole("button", { name: /^Choose year/ }));
    fireEvent.click(screen.getByRole("button", { name: "2024" }));
    fireEvent.click(screen.getByRole("button", { name: /^Choose month/ }));
    fireEvent.click(screen.getByRole("button", { name: "Feb" }));
    expect(screen.getByText("2026-12-04").textContent).toBe("2026-12-04");

    fireEvent.click(screen.getByRole("button", { name: "Thursday, 29.02.2024" }));
    expect(screen.getByText("2024-02-29").textContent).toBe("2024-02-29");
  });

  it("navigates months without changing the selected value", async () => {
    render(<ControlledPicker />);
    await openPicker();

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("heading", { name: "November 2026" })).toBeTruthy();
    expect(screen.getByText("2026-12-04").textContent).toBe("2026-12-04");

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeTruthy();
    expect(screen.getByText("2026-12-04").textContent).toBe("2026-12-04");
  });

  it("disables dates outside its range", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
    render(<ControlledPicker minDate="2026-12-10" maxDate="2026-12-20" />);
    await openPicker();

    expect(
      screen.getByRole("button", { name: "Thursday, 03.12.2026" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Thursday, 31.12.2026" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Previous month" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "Today" }).hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Thursday, 10.12.2026" }));
    expect(screen.getByText("2026-12-10").textContent).toBe("2026-12-10");
  });

  it("selects an allowed date from an adjacent month", async () => {
    render(<ControlledPicker initialValue="2026-11-30" maxDate="2026-12-31" />);
    await openPicker();

    fireEvent.click(screen.getByRole("button", { name: "Tuesday, 01.12.2026" }));
    expect(screen.getByText("2026-12-01").textContent).toBe("2026-12-01");
  });

  it("selects today only when the user activates the Today action", async () => {
    render(<ControlledPicker initialValue="2024-02-01" />);
    await openPicker();

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByText(getDateKey(getToday())).textContent).toBe(getDateKey(getToday()));
  });

  it("uses roving focus for arrows, week boundaries, month navigation, and selection", async () => {
    render(<ControlledPicker initialValue="2026-12-16" />);
    await openPicker();

    const selected = screen.getByRole("button", { name: "Wednesday, 16.12.2026" });
    expect(selected).toBe(document.activeElement);

    fireEvent.keyDown(selected, { key: "ArrowLeft", isComposing: true });
    expect(selected).toBe(document.activeElement);

    fireEvent.keyDown(selected, { key: "ArrowLeft" });
    expect(screen.getByRole("button", { name: "Tuesday, 15.12.2026" })).toBe(
      document.activeElement,
    );

    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Tuesday, 22.12.2026" })).toBe(
      document.activeElement,
    );

    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(screen.getByRole("button", { name: "Monday, 21.12.2026" })).toBe(document.activeElement);

    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(screen.getByRole("button", { name: "Sunday, 27.12.2026" })).toBe(document.activeElement);

    fireEvent.keyDown(document.activeElement!, { key: "PageUp" });
    const novemberDate = screen.getByRole("button", { name: "Friday, 27.11.2026" });
    expect(novemberDate).toBe(document.activeElement);

    fireEvent.keyDown(novemberDate, { key: " " });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("2026-11-27").textContent).toBe("2026-11-27");
  });

  it("uses the requested numeric date format", () => {
    const { rerender } = render(
      <DatePicker
        value="2026-12-04"
        onChange={() => undefined}
        label="Starts date"
        locale="en-US"
        dateFormat="YYYY-MM-DD"
      />,
    );

    expect(field().value).toBe("2026-12-04");
    rerender(<DatePicker value="2026-12-04" onChange={() => undefined} label="Starts date" />);
    expect(field().value).toBe("04.12.2026");
  });

  it("exposes invalid and disabled states accessibly", () => {
    const { rerender } = render(
      <DatePicker
        value="2026-12-04"
        onChange={() => undefined}
        label="Starts date"
        invalid
        errorMessage="Enter a valid start date."
      />,
    );

    const trigger = field();
    expect(trigger.getAttribute("aria-invalid")).toBe("true");
    const descriptions = trigger
      .getAttribute("aria-describedby")!
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(descriptions).toContain("Enter a valid start date.");

    rerender(
      <DatePicker value="2026-12-04" onChange={() => undefined} label="Starts date" disabled />,
    );
    expect(field().hasAttribute("disabled")).toBe(true);
  });

  it("bounds the year list and month list by the date constraints", async () => {
    render(<ControlledPicker minDate="2026-03-10" maxDate="2027-02-01" />);
    await openPicker();

    fireEvent.click(screen.getByRole("button", { name: /^Choose year/ }));
    const years = screen.getByRole("group", { name: "Years" });
    expect(years.textContent).toBe("20262027");

    fireEvent.click(screen.getByRole("button", { name: /^Choose month/ }));
    expect(screen.getByRole("button", { name: "Feb" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Mar" }).hasAttribute("disabled")).toBe(false);
  });
});

describe.each(DATE_FORMATS)("DatePicker with %s", (format) => {
  const typed = formatCalendarDate("2026-12-07", format);
  const enter = (value: string) => {
    fireEvent.change(field(), { target: { value } });
    fireEvent.keyDown(field(), { key: "Enter" });
  };

  it("shows the value, names the format and commits an ISO date", () => {
    render(<ControlledPicker dateFormat={format} />);

    expect(field().value).toBe(formatCalendarDate("2026-12-04", format));
    expect(field().placeholder).toBe(format);
    enter(typed);
    expect(committed()).toBe("2026-12-07");
  });

  it("commits on blur and keeps invalid input visible", () => {
    render(<ControlledPicker dateFormat={format} />);

    fireEvent.change(field(), { target: { value: typed } });
    fireEvent.blur(field());
    expect(committed()).toBe("2026-12-07");

    const wrong = typed.replace(/[./-]/g, " ");
    fireEvent.change(field(), { target: { value: wrong } });
    fireEvent.blur(field());
    expect(field().value).toBe(wrong);
    expect(field().checkValidity()).toBe(false);
    expect(committed()).toBe("2026-12-07");
  });

  it(`${format === "YYYY-MM-DD" ? "keeps ISO input strict" : "accepts single digit shorthand"}`, () => {
    render(<ControlledPicker dateFormat={format} />);

    enter(typed.replace("07", "7"));
    expect(committed()).toBe(format === "YYYY-MM-DD" ? "2026-12-04" : "2026-12-07");
  });
});

it("reformats the committed value when the date format changes", () => {
  const { rerender } = render(<ControlledPicker dateFormat="DD/MM/YYYY" />);
  expect(field().value).toBe("04/12/2026");

  rerender(<ControlledPicker dateFormat="MM/DD/YYYY" />);
  expect(field().value).toBe("12/04/2026");
  fireEvent.change(field(), { target: { value: "12/05/2026" } });
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(committed()).toBe("2026-12-05");
});

it.each([
  ["MM/DD/YYYY", "2026-12-07", "2026-12-07"],
  ["DD.MM.YYYY", "2026-12-07", "2026-12-07"],
  ["YYYY-MM-DD", "25.12.2026", "2026-12-25"],
  ["YYYY-MM-DD", "7.7.2026", "2026-07-07"],
  ["YYYY-MM-DD", "7.12.2026", "2026-12-07"],
  ["MM/DD/YYYY", "25.12.2026", "2026-12-04"],
] as const)(
  "with %s reads %s using the selected or legacy date order",
  (format, typed, expected) => {
    render(<ControlledPicker dateFormat={format} />);

    fireEvent.change(field(), { target: { value: typed } });
    fireEvent.keyDown(field(), { key: "Enter" });

    expect(committed()).toBe(expected);
  },
);
