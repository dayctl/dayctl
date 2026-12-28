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
  it.each([
    ["insert", true, false, false],
    ["normal", false, false, false],
    ["normal", true, true, false],
    ["normal", true, false, true],
  ] as const)(
    "resolves only in enabled Normal mode (mode=%s enabled=%s disabled=%s)",
    (mode, enabled, disabled, expectedToggle) => {
      render(<TestEditor initialMode={mode} enabled={enabled} disabled={disabled} />);
      focus("Title");

      expect(press("g")).toBe(mode === "normal" && enabled && !disabled ? false : true);
      expect(press("a")).toBe(mode === "normal" && enabled && !disabled ? false : true);

      expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
        String(expectedToggle),
      );
    },
  );

  it.each(["x", "z", " ", "Backspace", "Delete"])(
    "prevents text editing with %s in normal mode",
    (key) => {
      render(<TestEditor />);

      focus("Title");

      expect(press(key)).toBe(false);
      expectMode("normal");
    },
  );

  it.each(["Tab", "Escape"])("delegates %s to the surrounding UI", (key) => {
    render(<TestEditor />);

    focus("Title");

    expect(press(key)).toBe(true);
  });

  it.each([{ metaKey: true }, { ctrlKey: true }])("delegates modified Enter: %o", (options) => {
    render(<TestEditor />);

    focus("Title");

    expect(press("Enter", options)).toBe(true);
    expectMode("normal");
  });

  it("delegates Enter to a picker", () => {
    render(<TestEditor />);

    focus("Starts time");

    expect(press("Enter")).toBe(true);
    expectMode("normal");
  });

  it("delegates Enter to buttons", () => {
    render(<TestEditor />);

    screen
      .getByRole("button", {
        name: "Save",
      })
      .focus();

    expect(press("Enter")).toBe(true);
    expectMode("normal");
  });

  it("delegates keys while a picker is open", () => {
    render(<TestEditor pickerOpen />);

    const start = focus("Starts time");

    expect(press("j")).toBe(true);
    expect(document.activeElement).toBe(start);
    expectMode("normal");
  });

  it("does not intercept IME composition", () => {
    render(<TestEditor />);

    const title = focus("Title");

    expect(press("j", { isComposing: true })).toBe(true);

    expect(document.activeElement).toBe(title);
  });

  it("does not run Vim commands when disabled", () => {
    render(<TestEditor enabled={false} />);

    const title = focus("Title");

    expect(press("j")).toBe(true);
    expect(document.activeElement).toBe(title);
  });

  it("does not run Vim commands while saving", () => {
    render(<TestEditor disabled />);

    const title = focus("Title");

    expect(press("j")).toBe(true);
    expect(document.activeElement).toBe(title);
  });
});
