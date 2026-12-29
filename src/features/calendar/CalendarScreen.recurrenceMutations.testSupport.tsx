import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

export async function setup() {
  const repository = createMemoryEventRepository();
  const { seriesId } = await repository.createSeries!({
    event: {
      calendarId: "local-personal",
      title: "Standup",
      startsAt: localDateTimeToIso("2026-12-08", "09:00"),
      endsAt: localDateTimeToIso("2026-12-08", "09:30"),
    },
    timeZone: "UTC",
    recurrence: { frequency: "daily", interval: 1, end: { kind: "never" } },
  });
  const updateOccurrence = vi.spyOn(repository, "updateOccurrence");
  const deleteOccurrence = vi.spyOn(repository, "deleteOccurrence");
  const listRange = vi.spyOn(repository, "listRange");

  render(
    <PreferencesProvider>
      <WorkspaceScreen
        repository={repository}
        calendarRepository={createMemoryCalendarRepository()}
      />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "w" });

  return { repository, seriesId, updateOccurrence, deleteOccurrence, listRange };
}

export const occurrenceId = (series: string, day: string) => `${series}/${day}T090000`;

export const chips = (id: string) =>
  document.querySelectorAll<HTMLElement>(
    `[data-pager-current] [data-gesture="event"][data-event-id="${id}"]`,
  );

export async function openEditor(id: string) {
  fireEvent.click(chips(id)[0]);
  fireEvent.click(await screen.findByRole("button", { name: /^Edit/ }));
}

export function retitle(title: string) {
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: title } });
}

export const saveChanges = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
export const scopeGroup = () => screen.findByRole("group", { name: "Apply changes to" });
export const radio = (name: string | RegExp) =>
  screen.getByRole<HTMLInputElement>("radio", { name });
