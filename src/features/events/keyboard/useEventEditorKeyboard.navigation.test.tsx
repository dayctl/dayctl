import { screen } from "@testing-library/react";

import { describe, expect, it } from "vitest";

import {
  TestEditor,
  press,
  focus,
  render,
  prepareTests,
} from "./useEventEditorKeyboard.testSupport";

prepareTests();

describe("useEventEditorKeyboard", () => {
  it("navigates vertically with j and k", () => {
    render(<TestEditor />);

    const title = focus("Title");
    const calendar = screen.getByRole("button", {
      name: "Calendar",
    });

    expect(press("j")).toBe(false);
    expect(document.activeElement).toBe(calendar);

    expect(press("k")).toBe(false);
    expect(document.activeElement).toBe(title);
  });

  it("navigates horizontally with h and l", () => {
    render(<TestEditor />);

    const start = focus("Starts time");
    const end = screen.getByLabelText("Ends time");

    press("l");
    expect(document.activeElement).toBe(end);

    press("h");
    expect(document.activeElement).toBe(start);
  });

  it("preserves the column when moving vertically", () => {
    render(<TestEditor />);

    focus("Ends time");

    press("j");

    expect(document.activeElement).toBe(screen.getByLabelText("Ends date"));
  });

  it("skips a disabled calendar selector", () => {
    render(<TestEditor calendarDisabled />);

    focus("Title");
    press("j");

    expect(document.activeElement).toBe(screen.getByLabelText("Starts time"));
  });

  it("delegates Shift+Tab to native focus navigation", () => {
    render(<TestEditor />);

    focus("Title");

    expect(press("Tab", { shiftKey: true })).toBe(true);
  });

  it("supports repeated navigation", () => {
    render(<TestEditor />);

    focus("Title");

    press("j");
    press("j", { repeat: true });

    expect(document.activeElement).toBe(screen.getByLabelText("Starts time"));
  });
});
