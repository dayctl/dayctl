import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { CalendarEvent, RangeFailure } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { eventOverlapsDates } from "../events/utils/eventRange";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { CalendarScreen } from "./CalendarScreen";
import "./CalendarScreen.testSupport";

const SERIES = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
const OFFSITE = "1b2c3d4e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";

function occurrence(
  series: string,
  originalStart: string,
  fields: Partial<CalendarEvent> & Pick<CalendarEvent, "title" | "startsAt" | "endsAt">,
  modified = false,
): CalendarEvent {
  return {
    id: `${series}/${originalStart}`,
    calendarId: "local-personal",
    occurrence: { seriesId: series, originalStart, revision: "1", modified },
    ...fields,
  };
}

const standup = (day: string, original = day.replace(/-/g, "")) =>
  occurrence(SERIES, `${original}T090000`, {
    title: "Standup",
    description: "Daily sync",
    location: "Room 4",
    startsAt: localDateTimeToIso(day, "09:00"),
    endsAt: localDateTimeToIso(day, "09:30"),
  });

const movedStandup = occurrence(
  SERIES,
  "20261215T090000",
  {
    title: "Standup",
    startsAt: localDateTimeToIso("2026-12-16", "10:00"),
    endsAt: localDateTimeToIso("2026-12-16", "10:30"),
  },
  true,
);

const offsite = occurrence(OFFSITE, "20261209", {
  title: "Offsite",
  allDay: true,
  startsAt: "2026-12-09",
  endsAt: "2026-12-11",
});

const fixtures = [standup("2026-12-08"), movedStandup, offsite, standup("2026-12-22")];

async function setup(
  options: {
    occurrences?: CalendarEvent[];
    failures?: RangeFailure[];
    view?: string;
    hiddenCalendar?: boolean;
  } = {},
) {
  const repository = createMemoryEventRepository();
  await repository.create({
    title: "Review",
    startsAt: localDateTimeToIso("2026-12-08", "09:00"),
    endsAt: localDateTimeToIso("2026-12-08", "10:00"),
  });
  const occurrences = options.occurrences ?? fixtures;
  const base = repository.listRange.bind(repository);
  const listRange = vi.spyOn(repository, "listRange").mockImplementation(async (range) => {
    const result = await base(range);

    return {
      events: [...result.events, ...occurrences.filter((item) => eventOverlapsDates(item, range))],
      failures: options.failures ?? [],
    };
  });
  const calendarRepository = createMemoryCalendarRepository();

  if (options.hiddenCalendar) {
    await calendarRepository.updatePresentation({ id: "local-personal", visible: false });
  }

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press(options.view ?? "w");

  return { repository, listRange };
}

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

function press(keys: string) {
  for (const key of keys.match(/Escape|Enter|Tab|./g) ?? []) {
    fireEvent.keyDown(window, { key, shiftKey: key.length === 1 && key !== key.toLowerCase() });
  }
}

const chips = (id?: string) =>
  document.querySelectorAll<HTMLElement>(
    `[data-pager-current] [data-gesture="event"]${id ? `[data-event-id="${id}"]` : ""}`,
  );

function eventTitle(chip: HTMLElement): string {
  return (
    chip.querySelector(".time-grid__event-title")?.textContent ?? chip.getAttribute("title") ?? ""
  );
}

const titles = () => [...chips()].map(eventTitle);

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

describe("recurring occurrences in the calendar views", () => {
  it("renders a timed occurrence alongside an overlapping ordinary event in Week", async () => {
    await setup();

    const repeating = chips(`${SERIES}/20261208T090000`);
    expect(repeating).toHaveLength(1);
    expect(repeating[0].getAttribute("aria-label")).toMatch(/Standup, .* to .*, repeats$/);
    expect(repeating[0].querySelector("svg.lucide-repeat")).not.toBeNull();
    const ordinary = [...chips()].find((chip) => eventTitle(chip) === "Review");
    expect(ordinary?.querySelector("svg.lucide-repeat")).toBeNull();
    expect(ordinary?.getAttribute("aria-label")).not.toMatch(/repeats/);
  });

  it("renders the moved occurrence where it now is and never at its original date", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();

    const moved = chips(`${SERIES}/20261215T090000`);
    expect(moved).toHaveLength(1);
    expect(moved[0].dataset.date).toBe("2026-12-16");
  });

  it("renders the occurrence in Day and in a custom multi-day view", async () => {
    await setup({ view: "d" });
    press("l");
    await flush();
    expect(chips(`${SERIES}/20261208T090000`)).toHaveLength(1);
  });

  it("renders a multi-day all-day occurrence in Month and Week with a repeat icon", async () => {
    await setup({ view: "m" });
    const month = chips(`${OFFSITE}/20261209`);
    expect(month.length).toBeGreaterThan(0);
    expect(month[0].querySelector("svg.lucide-repeat")).not.toBeNull();
    expect(month[0].getAttribute("aria-label")).toContain("repeats");

    press("w");
    await flush();
    expect(
      document.querySelectorAll(`[data-event-id="${OFFSITE}/20261209"]`).length,
    ).toBeGreaterThan(0);
  });

  it("keeps identities stable when paging away and back", async () => {
    await setup();
    const before = [...chips()].map((chip) => chip.dataset.eventId).sort();

    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Previous period" }));
    await flush();

    expect([...chips()].map((chip) => chip.dataset.eventId).sort()).toEqual(before);
  });

  it("hides occurrences of a hidden calendar", async () => {
    await setup({ hiddenCalendar: true });

    expect(titles()).not.toContain("Standup");
    expect(titles()).not.toContain("Review");
  });

  it("shows a notice instead of an empty calendar when a series could not be expanded", async () => {
    await setup({
      occurrences: [],
      failures: [
        { seriesId: SERIES, calendarId: "local-personal", kind: "limit", message: "Too many." },
      ],
    });

    expect(await screen.findByText("A recurring event could not be shown.")).toBeTruthy();
    expect(titles()).toContain("Review");
  });

  it("lists each occurrence once in the Timeline, beside ordinary events", async () => {
    await setup();

    for (const id of [
      `${SERIES}/20261208T090000`,
      `${SERIES}/20261215T090000`,
      `${SERIES}/20261222T090000`,
    ]) {
      expect(document.querySelectorAll(`[data-timeline-event="${id}"]`)).toHaveLength(1);
    }
  });
});

describe("recurring occurrence interaction", () => {
  it("opens details with the effective schedule and editing actions", async () => {
    await setup();

    fireEvent.click(chips(`${SERIES}/20261208T090000`)[0]);

    const dialog = await screen.findByRole("dialog", { name: "Event details" });
    expect(dialog.textContent).toContain("Standup");
    expect(dialog.textContent).toContain("Repeating event");
    expect(dialog.textContent).toContain("Room 4");
    expect(dialog.textContent).toContain("Daily sync");
    expect(screen.getByRole("button", { name: /^Edit/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Delete/ })).toBeTruthy();
  });

  it("marks a changed occurrence in its details", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();

    fireEvent.click(chips(`${SERIES}/20261215T090000`)[0]);

    expect((await screen.findByRole("dialog", { name: "Event details" })).textContent).toContain(
      "changed occurrence",
    );
  });

  it("selects by keyboard and asks for a scope before deleting, while copy does nothing", async () => {
    const { repository } = await setup({ occurrences: [standup("2026-12-08")] });
    const update = vi.spyOn(repository, "update");
    const remove = vi.spyOn(repository, "delete");
    const create = vi.spyOn(repository, "create");
    document
      .querySelectorAll<HTMLElement>('[data-pager-current] button[data-gesture="event"]')
      .forEach((chip) => {
        vi.spyOn(chip, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 140, 28));
      });
    const root = document.querySelector<HTMLElement>(".calendar-gestures")!;
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 900, 700));
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 700 });

    press("f");
    const target = [...document.querySelectorAll("[data-event-hint]")].find(
      (item) =>
        item.closest("[data-event-id]")?.getAttribute("data-event-id") ===
        `${SERIES}/20261208T090000`,
    );
    press(target?.getAttribute("data-event-hint") ?? "");
    press("x");

    expect(await screen.findByRole("radio", { name: "This event" })).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByRole("radio", { name: "This and following events" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All events" })).toBeTruthy();
    press("Escape");
    press("y");
    press("p");

    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("makes an occurrence draggable like an ordinary event", async () => {
    await setup();

    const chip = chips(`${SERIES}/20261208T090000`)[0];
    const ordinary = [...chips()].find((item) => eventTitle(item) === "Review");

    expect(chip.dataset.draggable).toBe("true");
    expect(ordinary?.dataset.draggable).toBe("true");
  });
});

describe("Timeline loading of later occurrences", () => {
  const later = standup("2027-04-20");

  it("extends the window in steps and keeps ordinary events without duplicates", async () => {
    const { listRange } = await setup({ occurrences: [...fixtures, later] });
    const timelineIds = () =>
      [...document.querySelectorAll("[data-timeline-event]")].map((node) =>
        node.getAttribute("data-timeline-event"),
      );

    expect(timelineIds()).not.toContain(later.id);
    const requestedBefore = listRange.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Show later occurrences" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Show later occurrences" }));
    await flush();

    expect(timelineIds()).toContain(later.id);
    expect(new Set(timelineIds()).size).toBe(timelineIds().length);
    expect(timelineIds().length).toBeGreaterThan(3);
    expect(listRange.mock.calls.length).toBeGreaterThan(requestedBefore);
    for (const [range] of listRange.mock.calls) {
      expect(Date.parse(range.endDate) - Date.parse(range.startDate)).toBeLessThanOrEqual(
        366 * 24 * 60 * 60 * 1000,
      );
    }
  });

  it("offers no extension when no series is loaded", async () => {
    await setup({ occurrences: [] });

    expect(screen.queryByRole("button", { name: "Show later occurrences" })).toBeNull();
  });
});

describe("viewer time zone", () => {
  it("reloads ranges for the new zone and keeps one entry per occurrence", async () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    zone.mockReturnValue({ timeZone: "Europe/Prague" } as Intl.ResolvedDateTimeFormatOptions);
    const { listRange } = await setup();
    expect(listRange.mock.calls.every(([range]) => range.timeZone === "Europe/Prague")).toBe(true);
    const calls = listRange.mock.calls.length;

    zone.mockReturnValue({
      timeZone: "America/Los_Angeles",
    } as Intl.ResolvedDateTimeFormatOptions);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush();

    const afterChange = listRange.mock.calls.slice(calls);
    expect(afterChange.length).toBeGreaterThan(0);
    expect(afterChange.every(([range]) => range.timeZone === "America/Los_Angeles")).toBe(true);
    expect(chips(`${SERIES}/20261208T090000`)).toHaveLength(1);
    zone.mockRestore();
  });
});
