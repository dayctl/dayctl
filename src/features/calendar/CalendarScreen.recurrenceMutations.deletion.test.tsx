import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { overlay } from "./CalendarScreen.testSupport";
import {
  flush,
  setup,
  occurrenceId,
  chips,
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
