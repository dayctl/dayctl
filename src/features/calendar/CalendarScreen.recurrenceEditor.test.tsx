import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { CalendarEvent, CreateSeriesInput } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { EventRepository } from "../events/repositories/eventRepository";
import { addCalendarDays, localDateTimeToIso } from "../events/utils/eventDate";
import { eventOverlapsDates } from "../events/utils/eventRange";
import { CalendarScreen } from "./CalendarScreen";
import { overlay, pressEscape } from "./CalendarScreen.testSupport";

const SERIES = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
const created = { seriesId: SERIES, calendarId: "local-personal" };

function dailyOccurrences(input: CreateSeriesInput): CalendarEvent[] {
  const { event } = input;
  const start = event.startsAt.slice(0, 10);

  return Array.from({ length: 21 }, (_, index) => {
    const day = addCalendarDays(start, index);
    const key = day.replace(/-/g, "");

    return {
      ...event,
      id: `${SERIES}/${key}T090000`,
      startsAt: localDateTimeToIso(day, "09:00"),
      endsAt: localDateTimeToIso(day, "09:30"),
      occurrence: {
        seriesId: SERIES,
        originalStart: `${key}T090000`,
        revision: "1",
        modified: false,
        recurrence: input.recurrence,
      },
    };
  });
}

function seriesRepository(createSeries: EventRepository["createSeries"]) {
  const repository = createMemoryEventRepository();
  const stored: CalendarEvent[] = [];
  const base = repository.listRange.bind(repository);
  repository.listRange = async (range) => {
    const result = await base(range);

    return {
      ...result,
      events: [...result.events, ...stored.filter((item) => eventOverlapsDates(item, range))],
    };
  };
  repository.createSeries = async (input) => {
    const result = await createSeries!(input);
    stored.push(...dailyOccurrences(input));
    return result;
  };

  return repository;
}

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

async function open(repository: EventRepository) {
  render(
    <PreferencesProvider>
      <CalendarScreen
        repository={repository}
        calendarRepository={createMemoryCalendarRepository()}
      />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Standup" } });
}

function choose(select: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: select }), { key: "Enter" });
  return screen.findByRole("option", { name: option }).then((item) => fireEvent.click(item));
}

async function runCommand(command: string, enterNormalMode = false) {
  if (enterNormalMode) pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(input, { target: { value: command } });
  fireEvent.keyDown(input, { key: "Enter" });
  await flush();
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "Create event" }));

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
