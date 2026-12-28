import { screen } from "@testing-library/react";

import { describe, expect, it } from "vitest";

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
  it("enters insert mode with i", () => {
    render(<TestEditor />);

    focus("Title");

    expect(press("i")).toBe(false);
    expectMode("insert");
  });

  it("enters insert mode with Enter on a text field", () => {
    render(<TestEditor />);

    focus("Title");

    expect(press("Enter")).toBe(false);
    expectMode("insert");
  });

  it("appends at the end of a text field with a", () => {
    render(<TestEditor />);

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });

    input.focus();
    input.setSelectionRange(0, 0);

    expect(press("a")).toBe(false);
    expectMode("insert");

    expect(input.selectionStart).toBe(input.value.length);
    expect(input.selectionEnd).toBe(input.value.length);
  });

  it("does not enter insert mode on a button", () => {
    render(<TestEditor />);

    screen
      .getByRole("button", {
        name: "Calendar",
      })
      .focus();

    press("i");

    expectMode("normal");
  });

  it.each(["h", "j", "k", "l", "i", "a"])("does not intercept %s in insert mode", (key) => {
    render(<TestEditor initialMode="insert" />);

    const title = focus("Title");

    expect(press(key)).toBe(true);
    expect(document.activeElement).toBe(title);
    expectMode("insert");
  });
});
