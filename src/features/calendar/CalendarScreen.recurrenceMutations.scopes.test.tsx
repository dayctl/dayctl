import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { overlay } from "./CalendarScreen.testSupport";
import {
  flush,
  setup,
  occurrenceId,
  chips,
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
  it("asks for a scope before writing, defaulting to this event", async () => {
    const { seriesId, updateOccurrence } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();

    await scopeGroup();
    expect(radio("This event").checked).toBe(true);
    expect(updateOccurrence).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(updateOccurrence).toHaveBeenCalledTimes(1);
    expect(updateOccurrence.mock.calls[0][0]).toMatchObject({
      scope: "occurrence",
      target: { seriesId, originalStart: "20261209T090000" },
      event: { title: "Planning" },
    });
    expect(overlay()).toBeNull();
    expect(
      chips(occurrenceId(seriesId, "20261209"))[0].querySelector(".time-grid__event-title")
        ?.textContent,
    ).toBe("Planning");

    expect(
      chips(occurrenceId(seriesId, "20261210"))[0].querySelector(".time-grid__event-title")
        ?.textContent,
    ).toBe("Standup");
  });

  it("keeps the editor values when the selector is cancelled", async () => {
    const { seriesId, updateOccurrence } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.queryByRole("group", { name: "Apply changes to" })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Planning");
    expect(updateOccurrence).not.toHaveBeenCalled();
  });

  it("closes the selector with Escape without leaving the editor", async () => {
    const { seriesId } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();

    fireEvent.keyDown(screen.getByRole("radio", { name: "This event" }), { key: "Escape" });

    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Apply changes to" })).toBeNull(),
    );
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Planning");
  });

  it("disables this event when the repeat pattern changes", async () => {
    const { seriesId, updateOccurrence } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Repeat" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Every week" }));
    saveChanges();
    await scopeGroup();

    expect(radio(/^This event/).disabled).toBe(true);
    expect(screen.getByText(/cannot change how the series repeats/)).toBeTruthy();
    expect(radio("This and following events").checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(updateOccurrence.mock.calls[0][0]).toMatchObject({
      scope: "following",
      recurrence: { frequency: "weekly", interval: 1 },
    });
  });

  it("keeps the editor editable after :w and sends the refreshed revision on the next save", async () => {
    const { seriesId, updateOccurrence } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));

    const write = async (title: string) => {
      retitle(title);
      fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "Escape" });
      fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
      const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
      fireEvent.change(input, { target: { value: "w" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await flush();
      await scopeGroup();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await flush();
    };

    await write("Planning");
    fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "i" });
    await write("Planning again");

    expect(updateOccurrence).toHaveBeenCalledTimes(2);
    const [first, second] = updateOccurrence.mock.calls.map(([input]) => input.target);
    expect(second.seriesId).toBe(first.seriesId);
    expect(second.revision).not.toBe(first.revision);
    expect(screen.queryByRole("button", { name: "Repeating event saved" })).toBeNull();
  });

  it("invalidates the loaded ranges after a successful change", async () => {
    const { seriesId, listRange } = await setup();
    await openEditor(occurrenceId(seriesId, "20261209"));
    retitle("Planning");
    saveChanges();
    await scopeGroup();
    const before = listRange.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await flush();

    expect(listRange.mock.calls.length).toBeGreaterThan(before);
  });
});
