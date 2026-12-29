import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { Calendar } from "../calendars/calendar.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { CalendarEvent } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
export const press = (key: string) => fireEvent.keyDown(window, { key });

export function timed(id: string, day: string, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id,
    calendarId: "google-work",
    title: id,
    startsAt: localDateTimeToIso(day, "09:00"),
    endsAt: localDateTimeToIso(day, "10:00"),
    ...extra,
  };
}

interface SetupOptions {
  events?: CalendarEvent[];
  accessLevel?: Calendar["accessLevel"];
  view?: string;
}

export async function setup({
  events = [timed("Review", "2026-12-08"), timed("Planning", "2026-12-09")],
  accessLevel = "writer",
  view = "w",
}: SetupOptions = {}) {
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockResolvedValue({ events, failures: [] });
  const calendarRepository = createMemoryCalendarRepository();
  const [local] = await calendarRepository.list();
  const list = vi.spyOn(calendarRepository, "list").mockResolvedValue([
    local,
    {
      ...local,
      id: "google-work",
      name: "Work",
      source: "google",
      accessLevel,
      isDefault: false,
    },
  ]);

  let notify = () => {};
  calendarRepository.subscribe = (listener) => {
    notify = () => listener();
    return Promise.resolve(() => undefined);
  };

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press(view);
  await flush();

  return { repository, list, notifyCalendars: () => notify() };
}

export const current = (selector: string) =>
  document.querySelector<HTMLElement>(`[data-pager-current] ${selector}`)!;
export const chip = (id: string) => current(`[data-gesture="event"][data-event-id="${id}"]`);
export const item = (name: string) => screen.getByRole("menuitem", { name });
export const disabled = (name: string) => item(name).hasAttribute("data-disabled");
export const menu = () => screen.queryByRole("menu");

export async function openMenu(element: Element, init: MouseEventInit = {}) {
  const allowed = fireEvent.contextMenu(element, init);
  await flush();
  return allowed;
}

export async function choose(name: string) {
  fireEvent.click(item(name));
  await flush();
}
