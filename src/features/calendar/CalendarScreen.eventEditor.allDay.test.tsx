import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { getDateKey, getToday } from "../../shared/calendarDate";
import { formatCalendarDate } from "../../shared/dateFormat";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { addCalendarDays } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { expectEditorMode, overlay, pressEscape } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("keeps the selected calendar when creating an all-day event", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const startDate = getDateKey(getToday());
  const inclusiveEndDate = addCalendarDays(startDate, 1);

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendars} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Work day" },
  });

  const calendar = screen.getByRole("combobox", { name: "Calendar" });
  fireEvent.keyDown(calendar, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "Work" }));
  fireEvent.click(screen.getByRole("switch", { name: "All day" }));

  const startsDate = screen.getByLabelText("Starts date");
  fireEvent.change(startsDate, {
    target: { value: formatCalendarDate(startDate, "DD.MM.YYYY") },
  });
  fireEvent.keyDown(startsDate, { key: "Enter" });
  const endsDate = screen.getByLabelText("Ends date");
  fireEvent.change(endsDate, {
    target: { value: formatCalendarDate(inclusiveEndDate, "DD.MM.YYYY") },
  });
  fireEvent.keyDown(endsDate, { key: "Enter" });

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());

  expect(await repository.list()).toMatchObject([
    {
      calendarId: work.id,
      title: "Work day",
      allDay: true,
      startsAt: startDate,
      endsAt: addCalendarDays(inclusiveEndDate, 1),
    },
  ]);
});

it("creates an all-day event with ga in the selected writable calendar", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const date = getDateKey(getToday());

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendars} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "All day via Vim" } });
  const selector = screen.getByRole("combobox", { name: "Calendar" });
  fireEvent.keyDown(selector, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "Work" }));
  fireEvent.change(screen.getByLabelText("Starts time"), { target: { value: "11:15" } });
  fireEvent.change(screen.getByLabelText("Ends time"), { target: { value: "12:45" } });
  pressEscape();
  expectEditorMode("normal");

  fireEvent.keyDown(selector, { key: "g" });
  fireEvent.keyDown(selector, { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe("true");

  fireEvent.keyDown(selector, { key: "g" });
  fireEvent.keyDown(selector, { key: "a" });
  expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("11:15");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("12:45");

  fireEvent.keyDown(selector, { key: "g" });
  fireEvent.keyDown(selector, { key: "a" });

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());

  expect(await repository.list()).toMatchObject([
    {
      calendarId: work.id,
      title: "All day via Vim",
      allDay: true,
      startsAt: date,
      endsAt: addCalendarDays(date, 1),
    },
  ]);
});
