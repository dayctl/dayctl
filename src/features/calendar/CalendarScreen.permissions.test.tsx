import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { Calendar } from "../calendars/calendar.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { CalendarEvent } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { findDetails, overlay } from "./CalendarScreen.testSupport";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const press = (key: string) => fireEvent.keyDown(window, { key });

async function setup(
  options: { readOnly?: boolean; accessLevel?: Calendar["accessLevel"] } = {},
): Promise<HTMLElement> {
  const event: CalendarEvent = {
    id: "3f9d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
    calendarId: "google-work",
    title: "Review",
    startsAt: localDateTimeToIso("2026-12-08", "09:00"),
    endsAt: localDateTimeToIso("2026-12-08", "10:00"),
    ...(options.readOnly ? { readOnly: true } : {}),
  };
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockResolvedValue({ events: [event], failures: [] });
  const calendarRepository = createMemoryCalendarRepository();
  const local = await calendarRepository.list();
  vi.spyOn(calendarRepository, "list").mockResolvedValue([
    ...local,
    {
      ...local[0],
      id: "google-work",
      name: "Work",
      source: "google",
      accessLevel: options.accessLevel ?? "writer",
      isDefault: false,
    },
  ]);

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press("w");
  await flush();

  return document.querySelector<HTMLElement>(
    `[data-pager-current] [data-gesture="event"][data-event-id="${event.id}"]`,
  )!;
}

const handles = () => document.querySelectorAll("[data-pager-current] [data-gesture='resize']");

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

describe("editing an event of a connected calendar", () => {
  it("offers every edit entry point for a writable event", async () => {
    const chip = await setup();

    expect(chip.dataset.draggable).toBe("true");
    expect(handles().length).toBeGreaterThan(0);
    fireEvent.doubleClick(chip);

    expect(await screen.findByRole("dialog", { name: "Edit event" })).toBeTruthy();
  });

  it.each([
    ["an event Google protects", { readOnly: true }],
    ["an event of a read-only calendar", { accessLevel: "reader" as const }],
  ])("offers no edit entry point for %s", async (_name, options) => {
    const chip = await setup(options);

    expect(chip.dataset.draggable).toBe("false");
    expect(handles()).toHaveLength(0);
    fireEvent.doubleClick(chip);
    await findDetails();
    press("e");
    await flush();

    expect(overlay()?.getAttribute("aria-label")).toBe("Event details");
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
  });

  it("still lets a protected invitation be removed from a writable calendar", async () => {
    const chip = await setup({ readOnly: true });

    fireEvent.click(chip);
    await findDetails();

    expect(screen.getByRole("button", { name: "Delete event" })).toBeTruthy();
    expect(screen.getByText("Google doesn’t allow editing this event.")).toBeTruthy();
  });
});
