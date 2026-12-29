import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { getDateKey, getToday } from "../../shared/calendarDate";

import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { addCalendarDays, localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { findDetails, overlay, pressEscape } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("preserves calendar identity when a timed event becomes all-day", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const date = getDateKey(getToday());
  const created = await repository.create({
    calendarId: work.id,
    title: "Convert to all day",
    startsAt: localDateTimeToIso(date, "09:00"),
    endsAt: localDateTimeToIso(date, "10:00"),
  });

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendars} />
    </PreferencesProvider>,
  );

  const timeline = screen.getByRole("region", { name: "Timeline" });
  const row = await waitFor(() => {
    const event = timeline.querySelector(`[data-timeline-event="${created.id}"]`);
    expect(event).toBeTruthy();
    return event!;
  });
  fireEvent.click(row);
  await findDetails();
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  fireEvent.click(screen.getByRole("switch", { name: "All day" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() => expect(overlay()).toBeNull());
  expect(await repository.list()).toMatchObject([
    {
      id: created.id,
      calendarId: work.id,
      allDay: true,
      startsAt: date,
      endsAt: addCalendarDays(date, 1),
    },
  ]);
});

it("converts an existing all-day event to timed and keeps its identity and dates", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const start = getDateKey(getToday());
  const endExclusive = addCalendarDays(start, 3);
  const stored = await repository.create({
    calendarId: work.id,
    title: "Three-day event",
    allDay: true,
    startsAt: start,
    endsAt: endExclusive,
  });

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendars} />
    </PreferencesProvider>,
  );

  const timeline = screen.getByRole("region", { name: "Timeline" });
  const row = await waitFor(() => {
    const event = timeline.querySelector(`[data-timeline-event="${stored.id}"]`);
    expect(event).toBeTruthy();
    return event!;
  });
  fireEvent.click(row);
  await findDetails();
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "g" });
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "a" });

  expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("10:00");
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );

  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(overlay()).toBeNull());

  expect(await repository.list()).toMatchObject([
    {
      id: stored.id,
      calendarId: work.id,
      title: "Three-day event",
      startsAt: localDateTimeToIso(start, "09:00"),
      endsAt: localDateTimeToIso(addCalendarDays(endExclusive, -1), "10:00"),
    },
  ]);
  expect((await repository.list())[0].allDay ?? false).toBe(false);
});
