import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { afterEach, describe, expect, it, vi } from "vitest";

import { DatePicker } from "./DatePicker";
import { ControlledPicker, field, committed, openPicker } from "./DatePicker.testSupport";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
});
