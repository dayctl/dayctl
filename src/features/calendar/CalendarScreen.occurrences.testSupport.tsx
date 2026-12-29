import { act, fireEvent, render } from "@testing-library/react";
import { vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { CalendarEvent, RangeFailure } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { eventOverlapsDates } from "../events/utils/eventRange";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import "./CalendarScreen.testSupport";

export const SERIES = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
export const OFFSITE = "1b2c3d4e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";

export function occurrence(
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

export const standup = (day: string, original = day.replace(/-/g, "")) =>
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

export const fixtures = [standup("2026-12-08"), movedStandup, offsite, standup("2026-12-22")];

export async function setup(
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
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press(options.view ?? "w");

  return { repository, listRange };
}

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

export function press(keys: string) {
  for (const key of keys.match(/Escape|Enter|Tab|./g) ?? []) {
    fireEvent.keyDown(window, { key, shiftKey: key.length === 1 && key !== key.toLowerCase() });
  }
}

export const chips = (id?: string) =>
  document.querySelectorAll<HTMLElement>(
    `[data-pager-current] [data-gesture="event"]${id ? `[data-event-id="${id}"]` : ""}`,
  );

export function eventTitle(chip: HTMLElement): string {
  return (
    chip.querySelector(".time-grid__event-title")?.textContent ?? chip.getAttribute("title") ?? ""
  );
}
