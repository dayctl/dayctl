import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import type { EventRepository } from "../events/repositories/eventRepository";

import { overlay, pressEscape } from "./CalendarScreen.testSupport";
import {
  created,
  seriesRepository,
  flush,
  open,
  choose,
  save,
} from "./CalendarScreen.recurrenceEditor.testSupport";

async function runCommand(command: string, enterNormalMode = false) {
  if (enterNormalMode) pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(input, { target: { value: command } });
  fireEvent.keyDown(input, { key: "Enter" });
  await flush();
}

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

describe("recurring event creation in the editor", () => {
  it("creates a daily series and shows its occurrences in the Timeline", async () => {
    const createSeries = vi.fn<NonNullable<EventRepository["createSeries"]>>(() =>
      Promise.resolve(created),
    );
    await open(seriesRepository(createSeries));

    await choose("Repeat", "Every day");
    expect(screen.getByText(/^Repeats every day/)).toBeTruthy();
    save();

    await waitFor(() => expect(overlay()).toBeNull());
    expect(createSeries).toHaveBeenCalledOnce();
    expect(createSeries.mock.calls[0][0]).toMatchObject({
      event: { title: "Standup", calendarId: "local-personal" },
      recurrence: { frequency: "daily", interval: 1, end: { kind: "never" } },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Timeline" }).querySelectorAll("[data-timeline-event]")
          .length,
      ).toBeGreaterThan(5),
    );
  });

  it("sends custom weekly, monthly and ending choices", async () => {
    const createSeries = vi.fn<NonNullable<EventRepository["createSeries"]>>(() =>
      Promise.resolve(created),
    );
    await open(seriesRepository(createSeries));

    await choose("Repeat", "Custom");
    fireEvent.change(screen.getByLabelText("Repeat interval"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Friday" }));
    await choose("Repeat end", "Ends after occurrences");
    fireEvent.change(screen.getByLabelText("Number of occurrences"), { target: { value: "6" } });
    expect(screen.getByText("Repeats every 2 weeks on Monday and Friday, 6 times")).toBeTruthy();
    save();

    await waitFor(() => expect(createSeries).toHaveBeenCalledOnce());
    expect(createSeries.mock.calls[0][0].recurrence).toEqual({
      frequency: "weekly",
      interval: 2,
      weekdays: ["monday", "friday"],
      end: { kind: "afterCount", count: 6 },
    });
  });

  it("keeps the editor open after :w and turns the saved series read-only", async () => {
    const createSeries = vi.fn<NonNullable<EventRepository["createSeries"]>>(() =>
      Promise.resolve(created),
    );
    await open(seriesRepository(createSeries));
    await choose("Repeat", "Every week");

    await runCommand("w", true);

    await waitFor(() => expect(screen.getByText("Event saved.")).toBeTruthy());
    expect(overlay()).not.toBeNull();
    expect(createSeries).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Event title").matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: /Repeating event saved/ })).toHaveProperty(
      "disabled",
      true,
    );

    await runCommand("w");
    await waitFor(() => expect(screen.getByText("No changes to save.")).toBeTruthy());
    expect(createSeries).toHaveBeenCalledOnce();
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Standup");

    await runCommand("wq");
    await waitFor(() => expect(overlay()).toBeNull());
    expect(createSeries).toHaveBeenCalledOnce();
  });
});
