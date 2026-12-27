import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { CalendarScreen } from "./CalendarScreen";
import { overlay } from "./CalendarScreen.testSupport";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

async function setup() {
  const repository = createMemoryEventRepository();
  const { seriesId } = await repository.createSeries!({
    event: {
      calendarId: "local-personal",
      title: "Standup",
      startsAt: localDateTimeToIso("2026-12-08", "09:00"),
      endsAt: localDateTimeToIso("2026-12-08", "09:30"),
    },
    timeZone: "UTC",
    recurrence: { frequency: "daily", interval: 1, end: { kind: "never" } },
  });
  const updateOccurrence = vi.spyOn(repository, "updateOccurrence");
  const deleteOccurrence = vi.spyOn(repository, "deleteOccurrence");
  const listRange = vi.spyOn(repository, "listRange");

  render(
    <PreferencesProvider>
      <CalendarScreen
        repository={repository}
        calendarRepository={createMemoryCalendarRepository()}
      />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "w" });

  return { repository, seriesId, updateOccurrence, deleteOccurrence, listRange };
}

const occurrenceId = (series: string, day: string) => `${series}/${day}T090000`;

const chips = (id: string) =>
  document.querySelectorAll<HTMLElement>(
    `[data-pager-current] [data-gesture="event"][data-event-id="${id}"]`,
  );

async function openEditor(id: string) {
  fireEvent.click(chips(id)[0]);
  fireEvent.click(await screen.findByRole("button", { name: /^Edit/ }));
}

function retitle(title: string) {
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: title } });
}

const saveChanges = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
const scopeGroup = () => screen.findByRole("group", { name: "Apply changes to" });
const radio = (name: string | RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });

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

describe("deleting a recurring occurrence", () => {
  async function requestDelete(id: string) {
    fireEvent.click(chips(id)[0]);
    fireEvent.click(await screen.findByRole("button", { name: /^Delete/ }));
  }

  it("cancels one occurrence and keeps the rest", async () => {
    const { seriesId, deleteOccurrence } = await setup();
    await requestDelete(occurrenceId(seriesId, "20261209"));

    expect(radio("This event").checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Delete$|^Delete\s/ }));
    await flush();

    expect(deleteOccurrence.mock.calls[0][0]).toEqual({
      target: { seriesId, originalStart: "20261209T090000", revision: "1" },
      scope: "occurrence",
    });
    expect(chips(occurrenceId(seriesId, "20261209"))).toHaveLength(0);
    expect(chips(occurrenceId(seriesId, "20261210"))).toHaveLength(1);
    expect(overlay()).toBeNull();
  });

  it("truncates the series with this and following events", async () => {
    const { seriesId, deleteOccurrence } = await setup();
    await requestDelete(occurrenceId(seriesId, "20261209"));
    fireEvent.click(radio("This and following events"));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$|^Delete\s/ }));
    await flush();

    expect(deleteOccurrence.mock.calls[0][0].scope).toBe("following");
    expect(chips(occurrenceId(seriesId, "20261208"))).toHaveLength(1);
    expect(chips(occurrenceId(seriesId, "20261210"))).toHaveLength(0);
  });

  it("keeps the dialog open and the series when deletion fails", async () => {
    const { seriesId, deleteOccurrence } = await setup();
    deleteOccurrence.mockRejectedValueOnce(new Error("Locked."));
    await requestDelete(occurrenceId(seriesId, "20261209"));
    fireEvent.click(radio("All events"));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$|^Delete\s/ }));
    await flush();

    expect(screen.getByText("Locked.")).toBeTruthy();
    expect(chips(occurrenceId(seriesId, "20261209"))).toHaveLength(1);
  });

  it("removes every occurrence with all events", async () => {
    const { seriesId } = await setup();
    await requestDelete(occurrenceId(seriesId, "20261209"));
    fireEvent.click(radio("All events"));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$|^Delete\s/ }));
    await flush();

    expect(chips(occurrenceId(seriesId, "20261208"))).toHaveLength(0);
    expect(chips(occurrenceId(seriesId, "20261210"))).toHaveLength(0);
  });
});
