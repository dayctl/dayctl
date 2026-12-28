import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { afterEach, describe, expect, it } from "vitest";

import { formatTimeValue, from12Hour, parseTime, to12Hour } from "./timeValue";

import {
  Controlled,
  committed,
  field,
  option,
  openPicker,
  activeOption,
} from "./TimePicker.testSupport";

afterEach(cleanup);

describe("TimePicker 12-hour presentation", () => {
  it("converts between 24-hour values and 12-hour presentation", () => {
    expect(formatTimeValue("00:00", "12h")).toBe("12:00 AM");
    expect(formatTimeValue("12:00", "12h")).toBe("12:00 PM");
    expect(formatTimeValue("13:30", "12h")).toBe("1:30 PM");
    expect(formatTimeValue("13:30", "24h")).toBe("13:30");
    expect(to12Hour("00:15")).toEqual({
      hour: 12,
      minute: "15",
      period: "AM",
    });
    expect(from12Hour(12, "00", "AM")).toBe("00:00");
    expect(from12Hour(12, "00", "PM")).toBe("12:00");
    expect(from12Hour(1, "05", "PM")).toBe("13:05");
  });

  it("parses AM and PM entries and still accepts 24-hour entries", () => {
    expect(parseTime("12 am", "12h")).toBe("00:00");
    expect(parseTime("12:30 AM", "12h")).toBe("00:30");
    expect(parseTime("12pm", "12h")).toBe("12:00");
    expect(parseTime("9:15 p", "12h")).toBe("21:15");
    expect(parseTime("0 am", "12h")).toBeNull();
    expect(parseTime("13 pm", "12h")).toBeNull();
    expect(parseTime("14:00", "12h")).toBe("14:00");
    expect(parseTime("9pm", "24h")).toBeNull();
  });

  it("shows the committed value in 12-hour text", () => {
    render(<Controlled initialValue="00:00" format="12h" />);

    expect(field().value).toBe("12:00 AM");

    fireEvent.change(field(), {
      target: { value: "3:45 pm" },
    });

    fireEvent.blur(field());

    expect(committed()).toBe("15:45");
    expect(field().value).toBe("3:45 PM");
  });

  it("selects from the list using 12-hour labels", async () => {
    render(<Controlled format="12h" />);

    await openPicker();

    expect(activeOption()).toBe(option("9:07 AM"));

    fireEvent.click(option("12:15 PM"));

    expect(committed()).toBe("12:15");
    expect(field().value).toBe("12:15 PM");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(field());
    });
  });
});
