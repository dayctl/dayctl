import { act, fireEvent, render, screen } from "@testing-library/react";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { CalendarEvent, CreateSeriesInput } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { EventRepository } from "../events/repositories/eventRepository";
import { addCalendarDays, localDateTimeToIso } from "../events/utils/eventDate";
import { eventOverlapsDates } from "../events/utils/eventRange";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

export const SERIES = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
export const created = { seriesId: SERIES, calendarId: "local-personal" };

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

export function seriesRepository(createSeries: EventRepository["createSeries"]) {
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

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

export async function open(repository: EventRepository) {
  render(
    <PreferencesProvider>
      <WorkspaceScreen
        repository={repository}
        calendarRepository={createMemoryCalendarRepository()}
      />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Standup" } });
}

export function choose(select: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: select }), { key: "Enter" });
  return screen.findByRole("option", { name: option }).then((item) => fireEvent.click(item));
}

export const save = () => fireEvent.click(screen.getByRole("button", { name: "Create event" }));
