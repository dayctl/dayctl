import { useState } from "react";
import { act, cleanup, fireEvent, render as renderPlain, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../../app/preferences/preferences";
import type { EventEditorMode } from "../eventOverlay.types";
import { useEventEditorKeyboard } from "./useEventEditorKeyboard";
import { useEventEditorSequence } from "./useEventEditorSequence";

interface TestEditorProps {
  initialMode?: EventEditorMode;
  enabled?: boolean;
  disabled?: boolean;
  allDay?: boolean;
  calendarDisabled?: boolean;
  pickerOpen?: boolean;
}

function TestEditor({
  initialMode = "normal",
  enabled = true,
  disabled = false,
  allDay = false,
  calendarDisabled = false,
  pickerOpen = false,
}: TestEditorProps) {
  const [mode, setMode] = useState<EventEditorMode>(initialMode);
  const [isAllDay, setAllDay] = useState(allDay);
  const [cancelResult, setCancelResult] = useState<boolean | null>(null);

  const sequence = useEventEditorSequence();

  const keyboard = useEventEditorKeyboard({
    keyboard: {
      mode,
      setMode,
      sequence,
    },
    enabled,
    disabled,
    onToggleAllDay: () => setAllDay((current) => !current),
    onOpenCommandLine: () => setMode("command"),
  });

  return (
    <form onKeyDown={keyboard.handleKeyDown}>
      <output data-testid="mode">{mode}</output>
      <output data-testid="pending">{sequence.pending}</output>
      <output data-testid="cancel-result">{String(cancelResult)}</output>
      <button
        type="button"
        onClick={() => setCancelResult(sequence.cancel())}
        data-testid="cancel-sequence"
      >
        Cancel sequence
      </button>

      <input aria-label="Title" data-editor-field="title" defaultValue="Weekly meeting" />

      <button type="button" data-editor-field="calendar" disabled={calendarDisabled}>
        Calendar
      </button>

      {!isAllDay && (
        <>
          <input
            aria-label="Starts time"
            data-editor-field="startTime"
            aria-haspopup="listbox"
            aria-expanded={pickerOpen}
            defaultValue="09:00"
          />

          <input aria-label="Ends time" data-editor-field="endTime" defaultValue="10:00" />
        </>
      )}

      <input aria-label="Starts date" data-editor-field="startDate" />

      <input aria-label="Ends date" data-editor-field="endDate" />

      <button type="button" role="switch" aria-checked={isAllDay} data-editor-field="allDay">
        All day
      </button>

      <input aria-label="Location" data-editor-field="location" />

      <textarea aria-label="Description" data-editor-field="description" />

      <button type="button" data-editor-field="cancel">
        Cancel
      </button>

      <button type="button" data-editor-field="save">
        Save
      </button>
    </form>
  );
}

function press(key: string, options: KeyboardEventInit = {}): boolean {
  const target = document.activeElement;

  if (!(target instanceof HTMLElement)) {
    throw new Error("Missing focused element");
  }

  return fireEvent.keyDown(target, {
    key,
    ...options,
  });
}

function focus(label: string) {
  const element = screen.getByLabelText(label);
  element.focus();
  return element;
}

function expectMode(mode: EventEditorMode) {
  expect(screen.getByTestId("mode").textContent).toBe(mode);
}

const render = (editor: ReactElement) => renderPlain(editor, { wrapper: PreferencesProvider });

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => {
    const rects = [new DOMRect(0, 0, 100, 30)];

    return Object.assign(rects, {
      item: (index: number) => rects[index] ?? null,
    });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

  it("delegates Shift+Tab to native focus navigation", () => {
    render(<TestEditor />);

    focus("Title");

    expect(press("Tab", { shiftKey: true })).toBe(true);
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

  it("supports repeated navigation", () => {
    render(<TestEditor />);

    focus("Title");

    press("j");
    press("j", { repeat: true });

    expect(document.activeElement).toBe(screen.getByLabelText("Starts time"));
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
