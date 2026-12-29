import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { CalendarEvent } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { validateEvent } from "../events/utils/eventValidation";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const event: CalendarEvent = {
  id: "3f9d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
  calendarId: "",
  title: "",
  startsAt: localDateTimeToIso("2026-12-08", "09:00"),
  endsAt: localDateTimeToIso("2026-12-08", "10:00"),
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

describe("an event without a title", () => {
  it("shows a placeholder that saving another change never stores", async () => {
    const calendarRepository = createMemoryCalendarRepository();
    event.calendarId = (await calendarRepository.list())[0].id;
    const repository = createMemoryEventRepository();
    vi.spyOn(repository, "listRange").mockResolvedValue({ events: [event], failures: [] });
    const update = vi.spyOn(repository, "update").mockResolvedValue(event);
    render(
      <PreferencesProvider>
        <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
      </PreferencesProvider>,
    );
    await flush();
    fireEvent.keyDown(window, { key: "w" });
    await flush();

    const chip = document.querySelector<HTMLElement>(
      `[data-pager-current] [data-gesture="event"][data-event-id="${event.id}"]`,
    )!;
    expect(chip.textContent).toContain("(No title)");
    expect(chip.getAttribute("aria-label")).toMatch(/^\(No title\), /);

    fireEvent.doubleClick(chip);
    const dialog = await screen.findByRole("dialog", { name: "Edit event" });
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Event title" }).value).toBe("");

    fireEvent.submit(dialog.querySelector("form")!);
    await flush();

    expect(update).toHaveBeenCalledWith(
      event.id,
      expect.objectContaining({ title: "" }),
      undefined,
    );
  });

  it("is still refused for a new event", () => {
    expect(() => validateEvent({ ...event, title: " " })).toThrow("Event title is required.");
  });
});
