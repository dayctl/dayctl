import { cleanup, fireEvent, render } from "@testing-library/react";

import { afterEach, describe, expect, it, vi } from "vitest";

import { DATE_FORMATS, formatCalendarDate } from "../../../shared/dateFormat";

import { DatePicker } from "./DatePicker";
import { ControlledPicker, field, committed } from "./DatePicker.testSupport";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DatePicker", () => {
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
