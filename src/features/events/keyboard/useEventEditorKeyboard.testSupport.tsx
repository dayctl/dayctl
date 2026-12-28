import { useState } from "react";
import { cleanup, fireEvent, render as renderPlain, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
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

export function TestEditor({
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

export function press(key: string, options: KeyboardEventInit = {}): boolean {
  const target = document.activeElement;

  if (!(target instanceof HTMLElement)) {
    throw new Error("Missing focused element");
  }

  return fireEvent.keyDown(target, {
    key,
    ...options,
  });
}

export function focus(label: string) {
  const element = screen.getByLabelText(label);
  element.focus();
  return element;
}

export function expectMode(mode: EventEditorMode) {
  expect(screen.getByTestId("mode").textContent).toBe(mode);
}

export const render = (editor: ReactElement) =>
  renderPlain(editor, { wrapper: PreferencesProvider });

export function prepareTests() {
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
}
