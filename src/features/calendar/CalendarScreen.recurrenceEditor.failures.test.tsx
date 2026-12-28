import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { EventRepository } from "../events/repositories/eventRepository";

import { overlay } from "./CalendarScreen.testSupport";
import {
  SERIES,
  created,
  seriesRepository,
  flush,
  open,
  choose,
  save,
} from "./CalendarScreen.recurrenceEditor.testSupport";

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
  it("keeps the entered values and allows a retry when saving fails", async () => {
    const createSeries = vi
      .fn()
      .mockRejectedValueOnce(new Error("Disk full"))
      .mockResolvedValue({ seriesId: SERIES, calendarId: "local-personal" });
    await open(seriesRepository(createSeries));

    await choose("Repeat", "Every week");
    save();

    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Disk full");
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Standup");
    expect(screen.getByRole("combobox", { name: "Repeat" }).textContent).toContain("Every week");
    save();
    await waitFor(() => expect(overlay()).toBeNull());
    expect(createSeries).toHaveBeenCalledTimes(2);
  });

  it("blocks a duplicate submission while a series is saving", async () => {
    let finish: () => void = () => undefined;
    const createSeries = vi.fn(
      () =>
        new Promise<{ seriesId: string; calendarId: string }>((resolve) => {
          finish = () => resolve({ seriesId: SERIES, calendarId: "local-personal" });
        }),
    );
    await open(seriesRepository(createSeries));

    await choose("Repeat", "Every day");
    const button = screen.getByRole("button", { name: "Create event" });
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);
    fireEvent.click(button);
    await flush();
    finish();

    await waitFor(() => expect(overlay()).toBeNull());
    expect(createSeries).toHaveBeenCalledOnce();
  });

  it("rejects an invalid interval before calling the repository", async () => {
    const createSeries = vi.fn<NonNullable<EventRepository["createSeries"]>>(() =>
      Promise.resolve(created),
    );
    await open(seriesRepository(createSeries));

    await choose("Repeat", "Custom");
    fireEvent.change(screen.getByLabelText("Repeat interval"), { target: { value: "0" } });
    save();

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Enter a repeat interval from 1 to 999.",
    );
    expect(createSeries).not.toHaveBeenCalled();
  });

  it("creates ordinary events unchanged when the repeat stays off", async () => {
    const createSeries = vi.fn<NonNullable<EventRepository["createSeries"]>>(() =>
      Promise.resolve(created),
    );
    const repository = seriesRepository(createSeries);
    await open(repository);

    save();

    await waitFor(() => expect(overlay()).toBeNull());
    expect(createSeries).not.toHaveBeenCalled();
    expect(await repository.list()).toHaveLength(1);
  });

  it("hides the repeat field when the repository cannot create series", async () => {
    const repository = createMemoryEventRepository();
    delete repository.createSeries;
    await open(repository);

    expect(screen.queryByRole("combobox", { name: "Repeat" })).toBeNull();
  });
});
