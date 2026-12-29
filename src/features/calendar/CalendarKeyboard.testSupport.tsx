import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { CreateEventInput } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

import type { CalendarRepository } from "../calendars/calendarRepository";

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

export const review: CreateEventInput = {
  title: "Review",
  description: "Notes",
  location: "Room 4",
  startsAt: localDateTimeToIso("2026-12-08", "10:00"),
  endsAt: localDateTimeToIso("2026-12-08", "11:30"),
};

export async function setup(
  events: CreateEventInput[] = [],
  view = "w",
  calendarRepository?: CalendarRepository,
) {
  const repository = createMemoryEventRepository();

  for (const input of events) {
    await repository.create(input);
  }

  const create = vi.spyOn(repository, "create");
  const update = vi.spyOn(repository, "update");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press(view);

  return { repository, create, update };
}

export function press(keys: string, target: Element | Window = window) {
  for (const key of keys.match(/Escape|Enter|Shift\+Tab|Tab|./g) ?? []) {
    if (key === "Shift+Tab") {
      fireEvent.keyDown(target, { key: "Tab", shiftKey: true });
    } else {
      fireEvent.keyDown(target, { key, shiftKey: key.length === 1 && key !== key.toLowerCase() });
    }
  }
}

export function showHintGeometry() {
  const root = document.querySelector<HTMLElement>(".calendar-gestures")!;
  const visible = new DOMRect(0, 0, 900, 700);

  Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 700 });

  for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(visible);
  }

  for (const event of root.querySelectorAll<HTMLElement>('button[data-gesture="event"]')) {
    vi.spyOn(event, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 140, 28));
  }
}

export const selectedDay = () =>
  document.querySelector<HTMLElement>('[data-pager-current] .time-grid__day[data-selected="true"]')
    ?.dataset.date;

export const status = () =>
  `${screen.getByLabelText("Vim keyboard mode").textContent}${
    screen.queryByText("EVENTS") ? " · EVENTS" : ""
  }`;

export const draftColumns = () =>
  [...document.querySelectorAll<HTMLElement>("[data-pager-current] .time-grid__selection")].map(
    (element) => element.dataset.date,
  );

export function prepareTests() {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 7, 9));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
