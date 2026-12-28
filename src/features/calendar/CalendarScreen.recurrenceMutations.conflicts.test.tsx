import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { overlay } from "./CalendarScreen.testSupport";
import {
  flush,
  setup,
  occurrenceId,
  openEditor,
  retitle,
  saveChanges,
  scopeGroup,
  radio,
} from "./CalendarScreen.recurrenceMutations.testSupport";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("editing a recurring occurrence", () => {
  it("keeps values and the selector after a failed save and saves on retry once", async () => {
    const { seriesId, updateOccurrence } = await setup();
    updateOccurrence.mockRejectedValueOnce(new Error("Disk is full."));
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(screen.getByRole("alert").textContent).toContain("Disk is full.");
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Planning");
    expect(screen.getByRole("group", { name: "Apply changes to" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(updateOccurrence).toHaveBeenCalledTimes(2);
    expect(overlay()).toBeNull();
  });

  it("asks before discarding exceptions the new pattern would orphan", async () => {
    const { seriesId, updateOccurrence } = await setup();
    updateOccurrence.mockRejectedValueOnce(
      Object.assign(new Error("Changed events would be orphaned."), {
        code: "EXCEPTIONS_ORPHANED",
        detail: "token-1",
      }),
    );
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();
    fireEvent.click(radio("All events"));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(screen.getByText(/no longer fit the new pattern/)).toBeTruthy();
    expect(updateOccurrence.mock.calls[0][0].discardConfirmation).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Save and remove" }));
    await flush();

    expect(updateOccurrence.mock.calls[1][0].discardConfirmation).toBe("token-1");
  });

  it("never reuses a discard confirmation for a different scope", async () => {
    const { seriesId, updateOccurrence } = await setup();
    updateOccurrence.mockRejectedValueOnce(
      Object.assign(new Error("Changed events would be orphaned."), {
        code: "EXCEPTIONS_ORPHANED",
        detail: "token-1",
      }),
    );
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();
    fireEvent.click(radio("All events"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    fireEvent.click(radio("This and following events"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(updateOccurrence.mock.calls[1][0].scope).toBe("following");
    expect(updateOccurrence.mock.calls[1][0].discardConfirmation).toBeUndefined();
  });

  it("keeps the edits and the form open when the series changed underneath", async () => {
    const { seriesId, updateOccurrence } = await setup();
    updateOccurrence.mockRejectedValueOnce(
      Object.assign(new Error("This repeating event changed. Refresh the calendar."), {
        code: "OCCURRENCE_STALE",
      }),
    );
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(screen.getAllByText(/This repeating event changed/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Planning");
  });
});
