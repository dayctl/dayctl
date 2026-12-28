import { act, fireEvent, screen } from "@testing-library/react";

import { describe, expect, it, vi } from "vitest";

import {
  TestEditor,
  press,
  focus,
  expectMode,
  render,
  prepareTests,
} from "./useEventEditorKeyboard.testSupport";

prepareTests();

describe("useEventEditorKeyboard", () => {
  it("skips hidden time fields for all-day events", () => {
    render(<TestEditor allDay />);

    screen
      .getByRole("button", {
        name: "Calendar",
      })
      .focus();

    press("j");

    expect(document.activeElement).toBe(screen.getByLabelText("Starts date"));
  });

  it.each([
    "Title",
    "Calendar",
    "Starts time",
    "Ends time",
    "Starts date",
    "Ends date",
    "All day",
    "Location",
    "Description",
    "Cancel",
    "Save",
  ])("toggles all-day from the %s field using the shared sequence engine", (label) => {
    render(<TestEditor />);

    const target =
      screen.queryByLabelText(label) ??
      screen.getByRole(label === "All day" ? "switch" : "button", { name: label });
    target.focus();

    expect(press("g")).toBe(false);
    expect(screen.getByTestId("pending").textContent).toBe("g");
    expect(press("a")).toBe(false);

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByTestId("pending").textContent).toBe("");
  });

  it("keeps standalone Append and ignores gg or invalid sequence continuations", () => {
    render(<TestEditor />);

    const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    title.focus();
    title.setSelectionRange(0, 0);

    press("g");
    press("g");
    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(screen.getByTestId("pending").textContent).toBe("");

    press("g");
    press("x");
    expect(screen.getByTestId("pending").textContent).toBe("");

    press("a");
    expectMode("insert");
    expect(title.selectionStart).toBe(title.value.length);
  });

  it("does not repeat all-day toggling for held sequence keys", () => {
    render(<TestEditor />);
    focus("Title");

    press("g");
    press("g", { repeat: true });
    press("a", { repeat: true });

    expect(screen.getByTestId("pending").textContent).toBe("g");
    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "false",
    );

    press("a");
    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("clears pending input on window blur", () => {
    render(<TestEditor />);
    focus("Title");
    press("g");

    fireEvent(window, new Event("blur"));

    expect(screen.getByTestId("pending").textContent).toBe("");
  });

  it("reports and clears pending sequence cancellation", () => {
    render(<TestEditor />);
    focus("Title");

    press("g");
    fireEvent.click(screen.getByTestId("cancel-sequence"));
    expect(screen.getByTestId("pending").textContent).toBe("");
    expectMode("normal");
    expect(screen.getByTestId("cancel-result").textContent).toBe("true");

    fireEvent.click(screen.getByTestId("cancel-sequence"));
    expect(screen.getByTestId("cancel-result").textContent).toBe("false");
  });

  it("expires pending keys after one second and protects a newer sequence from an old timer", async () => {
    vi.useFakeTimers();
    render(<TestEditor />);
    focus("Title");

    press("g");
    await act(() => vi.advanceTimersByTimeAsync(600));
    press("x");
    press("g");
    await act(() => vi.advanceTimersByTimeAsync(500));

    expect(screen.getByTestId("pending").textContent).toBe("g");

    await act(() => vi.advanceTimersByTimeAsync(501));
    expect(screen.getByTestId("pending").textContent).toBe("");
    expectMode("normal");
  });

  it("clears a pending sequence on IME or modifier input", () => {
    render(<TestEditor />);
    focus("Title");
    press("g");
    press("a", { isComposing: true });

    expect(screen.getByTestId("pending").textContent).toBe("");
    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "false",
    );

    press("g");
    press("a", { ctrlKey: true });
    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("moves focus to All day before hiding the active time field and restores navigation", () => {
    render(<TestEditor />);
    const startTime = focus("Starts time");

    press("g");
    press("a");

    const allDay = screen.getByRole("switch", { name: "All day" });
    expect(document.activeElement).toBe(allDay);
    expect(screen.queryByLabelText("Starts time")).toBeNull();

    press("k");
    expect(document.activeElement).toBe(screen.getByLabelText("Starts date"));

    press("j");
    expect(document.activeElement).toBe(allDay);

    press("g");
    press("a");
    expect(screen.getByLabelText("Starts time")).toBeTruthy();
    expect(document.activeElement).toBe(allDay);
    expect(startTime.isConnected).toBe(false);
  });
});
