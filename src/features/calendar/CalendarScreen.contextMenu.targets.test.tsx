import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { CalendarEvent } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { findDetails } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import {
  flush,
  setup,
  current,
  chip,
  item,
  disabled,
  menu,
  openMenu,
  choose,
} from "./CalendarScreen.contextMenu.testSupport";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

describe("empty calendar context menu", () => {
  it("creates and pastes at the clicked time", async () => {
    const { repository } = await setup();
    const create = vi.spyOn(repository, "create");
    await openMenu(current('[data-gesture="slot"]'));
    expect(disabled("Paste event")).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await flush();

    await openMenu(chip("Review"));
    await choose("Copy event");
    const column = current('[data-gesture="slot"][data-date="2026-12-10"]');
    const { gridStart, gridEnd } = column.dataset;
    const height = Number(gridEnd) - Number(gridStart);
    vi.spyOn(column, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, height));
    await openMenu(column, { clientY: 14 * 60 + 40 - Number(gridStart) });
    await choose("Paste event");
    fireEvent.click(await screen.findByRole("button", { name: "Create event" }));
    await flush();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        calendarId: "google-work",
        title: "Review",
        startsAt: localDateTimeToIso("2026-12-10", "14:30"),
        endsAt: localDateTimeToIso("2026-12-10", "15:30"),
      }),
      { minutes: [] },
    );
  });

  it("keeps the default start time of a month cell", async () => {
    await setup({ view: "m" });
    await openMenu(current('[data-gesture="day"][data-date="2026-12-10"]'));
    await choose("New event");

    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
  });

  it("creates an all-day event from the all-day row", async () => {
    await setup();
    await openMenu(current('[data-gesture="allday"][data-date="2026-12-10"]'));
    await choose("New event");

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("supports contextual copy and paste shortcuts", async () => {
    await setup();
    await openMenu(chip("Review"));

    fireEvent.keyDown(item("Open event"), {
      key: "y",
    });

    await flush();
    expect(menu()).toBeNull();

    await openMenu(current('[data-gesture="slot"]'));

    expect(disabled("Paste event")).toBe(false);

    fireEvent.keyDown(item("New event"), {
      key: "p",
    });

    expect(
      await screen.findByRole("button", {
        name: "Create event",
      }),
    ).toBeTruthy();
  });
});

describe("multi-day and timeline targets", () => {
  const trip: CalendarEvent = {
    id: "Trip",
    calendarId: "google-work",
    title: "Trip",
    allDay: true,
    startsAt: "2026-12-08",
    endsAt: "2026-12-11",
  };

  it("anchors a multi-day event at the clicked date", async () => {
    await setup({ events: [trip], view: "m" });
    const bar = chip("Trip");
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 20));
    await openMenu(bar, { clientX: 250 });
    await choose("Open event");

    expect(await findDetails()).toBeTruthy();
  });

  it("opens a timeline event from outside the visible range", async () => {
    const repository = createMemoryEventRepository();
    await repository.create({
      title: "Offsite",
      startsAt: localDateTimeToIso("2027-03-02", "09:00"),
      endsAt: localDateTimeToIso("2027-03-02", "10:00"),
    });
    render(
      <PreferencesProvider>
        <WorkspaceScreen repository={repository} />
      </PreferencesProvider>,
    );
    await flush();

    expect(document.querySelector('[data-gesture="event"]')).toBeNull();
    await openMenu(document.querySelector("[data-timeline-event]")!);
    await choose("Open event");

    expect((await findDetails()).textContent).toContain("Offsite");
  });
});
