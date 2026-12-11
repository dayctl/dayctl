import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import type { EventRepository } from "../events/repositories/eventRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { CalendarScreen } from "./CalendarScreen";
import "./CalendarScreen.testSupport";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderScreen(repository: EventRepository) {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next period" }));
const previous = () => fireEvent.click(screen.getByRole("button", { name: "Previous period" }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it("loads the rendered pages through bounded range requests", async () => {
  const repository = createMemoryEventRepository();
  const listRange = vi.spyOn(repository, "listRange");

  renderScreen(repository);
  await waitFor(() => expect(listRange).toHaveBeenCalled());

  for (const [range] of listRange.mock.calls) {
    const days = (Date.parse(range.endDate) - Date.parse(range.startDate)) / (24 * 60 * 60 * 1000);
    expect(days).toBeLessThanOrEqual(366);
    expect(range.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }
});

it("requests each month once while paging forward and back", async () => {
  const repository = createMemoryEventRepository();
  const listRange = vi.spyOn(repository, "listRange");
  renderScreen(repository);
  await settle();

  for (let step = 0; step < 6; step += 1) {
    next();
    await settle();
  }
  const forward = listRange.mock.calls.length;
  for (let step = 0; step < 6; step += 1) {
    previous();
    await settle();
  }

  const starts = listRange.mock.calls.map(([range]) => range.startDate);
  expect(new Set(starts).size).toBe(starts.length);
  expect(forward).toBeLessThanOrEqual(2 + 3 + 6);
  expect(listRange.mock.calls.length).toBeLessThanOrEqual(forward + 1);
});

it("finds an event far outside the loaded range through search and opens it", async () => {
  const repository = createMemoryEventRepository();
  await repository.create({
    title: "Anniversary dinner",
    allDay: true,
    startsAt: "2031-05-14",
    endsAt: "2031-05-15",
  });
  const listRange = vi.spyOn(repository, "listRange");
  renderScreen(repository);
  await settle();
  expect(listRange.mock.calls.every(([range]) => range.endDate < "2031-01-01")).toBe(true);

  fireEvent.click(screen.getAllByRole("button", { name: "Search events and commands" })[0]);
  fireEvent.change(screen.getByRole("combobox", { name: "Search events and commands" }), {
    target: { value: "anniversary" },
  });
  fireEvent.click(await screen.findByRole("option", { name: /Anniversary dinner/ }));

  expect(await screen.findByRole("dialog", { name: "Event details" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Anniversary dinner" })).toBeTruthy();
  expect(listRange.mock.calls.some(([range]) => range.startDate <= "2031-05-14")).toBe(true);
});

it("tells the user when recurring events could not be expanded instead of showing nothing", async () => {
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockResolvedValue({
    events: [],
    failures: [
      { seriesId: "series", calendarId: "local-personal", kind: "unsupported", message: "No." },
    ],
  });

  renderScreen(repository);

  expect(await screen.findByText("A recurring event could not be shown.")).toBeTruthy();
});

it("offers editing and deletion for an expanded occurrence", async () => {
  const repository = createMemoryEventRepository();
  const series = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
  vi.spyOn(repository, "listRange").mockResolvedValue({
    events: [
      {
        id: `${series}/20261209T090000`,
        calendarId: "local-personal",
        title: "Standup",
        startsAt: new Date(2026, 11, 9, 9).toISOString(),
        endsAt: new Date(2026, 11, 9, 10).toISOString(),
        occurrence: {
          seriesId: series,
          originalStart: "20261209T090000",
          revision: "1",
          modified: false,
        },
      },
    ],
    failures: [],
  });

  renderScreen(repository);
  const events = await screen.findAllByText("Standup");
  fireEvent.click(events[0]);

  expect(await screen.findByRole("dialog", { name: "Event details" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Edit/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Delete/ })).toBeTruthy();
});

it("lists every upcoming event in the Timeline, far beyond the loaded range", async () => {
  const repository = createMemoryEventRepository();
  await repository.create({
    title: "Far future review",
    allDay: true,
    startsAt: "2031-05-14",
    endsAt: "2031-05-15",
  });

  renderScreen(repository);

  expect(await screen.findByText("Far future review")).toBeTruthy();
});
