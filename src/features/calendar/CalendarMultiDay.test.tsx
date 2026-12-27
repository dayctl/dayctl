import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CreateEventInput } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { CalendarScreen } from "./CalendarScreen";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));
const scrollIntoView = vi.fn();

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(async () => {
  cleanup();
  await flush();
  scrollIntoView.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

const trip: CreateEventInput = {
  title: "Trip",
  startsAt: localDateTimeToIso("2026-12-07", "10:00"),
  endsAt: localDateTimeToIso("2026-12-09", "14:00"),
};

async function renderView(key: "w" | "m", events: CreateEventInput[] = []) {
  const repository = createMemoryEventRepository();

  for (const input of events) {
    await repository.create(input);
  }

  const create = vi.spyOn(repository, "create");
  const update = vi.spyOn(repository, "update");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key });

  return { repository, create, update };
}

const body = ".time-grid__body [data-pager-current]";
const column = (date: string) =>
  document.querySelector<HTMLElement>(`${body} [data-gesture="slot"][data-date="${date}"]`)!;
const cell = (selector: string, date: string) =>
  document.querySelector<HTMLElement>(`[data-pager-current] ${selector}[data-date="${date}"]`)!;
const drafts = () => document.querySelectorAll("[data-event-draft]");

const mouse = (y: number, x = 0) => ({
  pointerType: "mouse",
  pointerId: 1,
  button: 0,
  clientX: x,
  clientY: y,
});

function mockGeometry() {
  for (const element of document.querySelectorAll<HTMLElement>(`${body} [data-gesture="slot"]`)) {
    element.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
  }
}

function drag(from: HTMLElement, y: number, to: HTMLElement | null, toY: number, release = true) {
  document.elementFromPoint = () => to;
  fireEvent.pointerDown(from, mouse(y));
  fireEvent.pointerMove(from, mouse(toY, 100));

  if (release) {
    fireEvent.pointerUp(from, mouse(toY, 100));
  }
}

async function submit(title: string) {
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: title } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await flush();
}

describe("timed multi-day creation", () => {
  it("opens one editor with the full range and draws every segment", async () => {
    const { repository, create } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840);

    expect(document.activeElement).toBe(screen.getByLabelText("Event title"));
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("14:15");
    expect([...drafts()].map((element) => element.getAttribute("data-date"))).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ]);
    expect(create).not.toHaveBeenCalled();
    expect(await repository.list()).toEqual([]);

    await submit("Offsite");

    expect(create).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      title: "Offsite",
      startsAt: localDateTimeToIso("2026-12-07", "10:00"),
      endsAt: localDateTimeToIso("2026-12-09", "14:15"),
    });
  });

  it("shows visual selection times and total duration before editing", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840, false);

    const preview = document.querySelector<HTMLElement>(
      '[data-pager-current] .time-grid__selection[data-first="true"]',
    );
    expect(preview?.textContent).toContain("10:00 –");
    expect(preview?.textContent).toContain("52h 15m");
    expect(preview?.textContent).not.toContain("New event");

    fireEvent.keyDown(window, { key: "Escape" });
  });

  it("produces the same range when dragging backwards", async () => {
    const { repository } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-09"), 840, column("2026-12-07"), 600);
    await submit("Offsite");

    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-07", "10:00"),
      endsAt: localDateTimeToIso("2026-12-09", "14:15"),
    });
  });

  it("follows a reversal within one gesture", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-08"), 600, column("2026-12-10"), 600, false);
    expect(document.querySelectorAll(".time-grid__selection")).toHaveLength(3);

    document.elementFromPoint = () => column("2026-12-08");
    fireEvent.pointerMove(window, mouse(660, 100));
    expect(document.querySelectorAll(".time-grid__selection")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "Escape" });
  });

  it("requests a single scroll for the draft however many segments it has", async () => {
    await renderView("w");
    mockGeometry();
    scrollIntoView.mockClear();

    drag(column("2026-12-07"), 600, column("2026-12-10"), 840);

    expect(drafts()).toHaveLength(4);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Offsite" } });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(drafts()[0].textContent).toContain("Offsite");
  });

  it("cancels on Escape and on a release outside any column without opening anything", async () => {
    const { create } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840, false);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(window, mouse(840, 100));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(drafts()).toHaveLength(0);

    drag(column("2026-12-07"), 600, null, 840);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector(".time-grid__selection")).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("removes the whole draft when the editor is dismissed", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840);
    expect(drafts()).toHaveLength(3);

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();
    expect(document.querySelector('[data-keyboard-mode="normal"]')).toBeTruthy();
    expect(drafts()).toHaveLength(3);

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();

    expect(drafts()).toHaveLength(0);
  });
});

describe("all-day creation", () => {
  it("creates a date-only range with an exclusive end from the all-day row", async () => {
    const { repository } = await renderView("w");

    drag(
      cell('[data-gesture="allday"]', "2026-12-08"),
      0,
      cell('[data-gesture="allday"]', "2026-12-10"),
      0,
    );

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(".time-grid__all-day-draft .calendar-draft-chip"),
      ].map((element) => [element.dataset.date, element.dataset.endDate, element.style.gridColumn]),
    ).toEqual([["2026-12-08", "2026-12-10", "2 / 5"]]);

    await submit("Conference");

    expect((await repository.list())[0]).toMatchObject({
      allDay: true,
      startsAt: "2026-12-08",
      endsAt: "2026-12-11",
    });
  });

  it("selects chronologically across week rows in the month view", async () => {
    const { repository } = await renderView("m");

    drag(
      cell('[data-gesture="day"]', "2026-12-09"),
      0,
      cell('[data-gesture="day"]', "2026-12-14"),
      0,
    );

    expect(
      [...document.querySelectorAll<HTMLElement>(".month-view__draft")].map((segment) => [
        segment.dataset.date,
        segment.dataset.endDate,
        segment.style.gridColumn,
      ]),
    ).toEqual([
      ["2026-12-09", "2026-12-13", "3 / 8"],
      ["2026-12-14", "2026-12-14", "1 / 2"],
    ]);

    await submit("Holiday");

    expect((await repository.list())[0]).toMatchObject({
      allDay: true,
      startsAt: "2026-12-09",
      endsAt: "2026-12-15",
    });
  });

  it("does not turn a plain click on a month day into a range", async () => {
    await renderView("m");

    fireEvent.pointerDown(cell('[data-gesture="day"]', "2026-12-09"), mouse(0));
    fireEvent.pointerUp(cell('[data-gesture="day"]', "2026-12-09"), mouse(0));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelectorAll(".calendar-draft-chip")).toHaveLength(0);
  });
});

describe("multi-day events", () => {
  it("exposes the start handle only on the first segment and the end handle on the last", async () => {
    await renderView("w", [trip]);

    const handles = [...document.querySelectorAll(`${body} [data-gesture="resize"]`)].map(
      (handle) => `${handle.getAttribute("data-edge")}:${handle.getAttribute("data-date")}`,
    );

    expect(handles.sort()).toEqual(["end:2026-12-09", "start:2026-12-07"]);
  });

  it("moves the whole event when a continuation segment is dragged, in one update", async () => {
    const { repository, update } = await renderView("w", [trip]);
    mockGeometry();

    const middle = document.querySelector<HTMLElement>(
      `${body} [data-gesture="event"][data-date="2026-12-08"]`,
    )!;

    drag(middle, 0, column("2026-12-10"), 0);
    await flush();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-09", "10:00"),
      endsAt: localDateTimeToIso("2026-12-11", "14:00"),
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0]).toMatchObject({
      startsAt: trip.startsAt,
      endsAt: trip.endsAt,
    });
  });

  it("resizes the end across days and refuses an inverted range", async () => {
    const { repository, update } = await renderView("w", [trip]);
    mockGeometry();

    const handle = document.querySelector<HTMLElement>(
      `${body} [data-gesture="resize"][data-edge="end"]`,
    )!;

    drag(handle, 840, column("2026-12-11"), 360);
    await flush();

    expect((await repository.list())[0].endsAt).toBe(localDateTimeToIso("2026-12-11", "06:00"));

    const start = document.querySelector<HTMLElement>(
      `${body} [data-gesture="resize"][data-edge="start"]`,
    )!;

    update.mockClear();
    drag(start, 600, column("2026-12-12"), 600);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });
});
