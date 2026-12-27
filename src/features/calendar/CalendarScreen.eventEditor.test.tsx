import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { getDateKey, getToday } from "../../shared/calendarDate";
import { formatCalendarDate } from "../../shared/dateFormat";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { addCalendarDays, localDateTimeToIso } from "../events/utils/eventDate";
import { CalendarScreen } from "./CalendarScreen";
import {
  clickOutside,
  expectEditorMode,
  findDetails,
  overlay,
  pressEscape,
  renderWithEvent,
  saveAndReopen,
  selectCalendarView,
  stubCompactLayout,
} from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("creates an all-day event, opens it across views, edits it, and confirms deletion", async () => {
  const repository = createMemoryEventRepository();
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  expect(document.activeElement).toBe(screen.getByLabelText("Event title"));

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Planning days" },
  });

  fireEvent.click(screen.getByRole("switch", { name: "All day" }));

  fireEvent.keyDown(screen.getByLabelText("Starts date"), { key: "ArrowDown" });
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "Starts date date picker" })).getByRole("button", {
      name: "Friday, 04.12.2026",
    }),
  );
  fireEvent.keyDown(screen.getByLabelText("Ends date"), { key: "ArrowDown" });
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "Ends date date picker" })).getByRole("button", {
      name: "Sunday, 06.12.2026",
    }),
  );

  fireEvent.change(screen.getByLabelText("Location"), {
    target: { value: "Room 4" },
  });

  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "First line\nSecond line" },
  });

  const created = await saveAndReopen("Create event", "Planning days");

  expect(within(created).getByRole("heading", { name: "Planning days" })).toBeTruthy();
  expect(within(created).getByText("Room 4")).toBeTruthy();
  expect(created.textContent).toContain("First line\nSecond line");

  fireEvent.keyDown(window, { key: "Escape" });

  const timeline = screen.getByRole("region", {
    name: "Timeline",
  });

  fireEvent.click(timeline.querySelector("[data-timeline-event]")!);

  expect(await findDetails()).toBeTruthy();

  fireEvent.keyDown(window, { key: "Escape" });

  await selectCalendarView("Week");

  expect(
    screen.getAllByRole("group", {
      name: /All-day events for/,
    }),
  ).toHaveLength(7);

  const persisted = (await repository.list())[0];
  const spanningBars = document.querySelectorAll<HTMLElement>(`[data-event-id="${persisted.id}"]`);
  expect(spanningBars).toHaveLength(1);
  expect(spanningBars[0].dataset.eventStartDate).toBe(persisted.startsAt.slice(0, 10));
  expect(spanningBars[0].dataset.eventEndDate).toBe(persisted.endsAt.slice(0, 10));

  fireEvent.click(spanningBars[0]);

  expect(await findDetails()).toBeTruthy();

  fireEvent.keyDown(window, { key: "e" });

  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Planning days");

  expect(document.activeElement).toBe(screen.getByLabelText("Event title"));

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Updated planning" },
  });

  fireEvent.change(screen.getByLabelText("Location"), {
    target: { value: "" },
  });

  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "" },
  });

  const updated = await saveAndReopen("Save changes", "Updated planning");

  expect(within(updated).queryByText("Room 4")).toBeNull();
  expect(updated.textContent).not.toContain("First line\nSecond line");

  fireEvent.keyDown(window, { key: "x" });

  expect(screen.getByRole("alert").textContent).toContain("Delete “Updated planning”?");

  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));

  fireEvent.keyDown(window, { key: "Escape" });

  expect(screen.queryByText("Delete “Updated planning”?")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Delete event" }));

  fireEvent.click(screen.getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(overlay()).toBeNull());

  expect(
    screen.queryByRole("button", {
      name: "All day Updated planning",
    }),
  ).toBeNull();
});

it("discards a dirty draft after leaving Insert mode and submits timed events with Ctrl+Enter", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const draftTitle = screen.getByLabelText<HTMLInputElement>("Event title");

  expectEditorMode("insert");
  expect(document.activeElement).toBe(draftTitle);

  fireEvent.change(draftTitle, {
    target: { value: "Thrown away" },
  });

  pressEscape();

  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
  expect(draftTitle.value).toBe("Thrown away");

  pressEscape();

  expect(overlay()).toBeNull();
  expect(screen.queryByText("Thrown away")).toBeNull();

  fireEvent.keyDown(window, { key: "a" });

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  expectEditorMode("insert");
  expect(document.activeElement).toBe(title);
  expect(title.value).toBe("");

  fireEvent.change(title, {
    target: { value: "Timed meeting" },
  });

  fireEvent.keyDown(title, {
    key: "Enter",
    ctrlKey: true,
  });

  await waitFor(() => expect(overlay()).toBeNull());

  await selectCalendarView("Week");

  const timedEvent = screen.getByRole("button", {
    name: /Timed meeting, /,
  });

  fireEvent.click(timedEvent);

  expect((await findDetails()).textContent).toContain("09:00");

  fireEvent.doubleClick(timedEvent);

  expect(await screen.findByLabelText("Event title")).toBeTruthy();
  expectEditorMode("insert");
});

it("does not let Ctrl+Enter save invalid picker drafts", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  const title = screen.getByLabelText("Event title");
  fireEvent.change(title, { target: { value: "Validated event" } });

  const startsDate = screen.getByLabelText("Starts date");
  fireEvent.change(startsDate, { target: { value: "31.02.2026" } });
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true });
  expect(overlay()).toBeTruthy();
  expect(startsDate.getAttribute("aria-invalid")).toBe("true");

  const startsTime = screen.getByLabelText("Starts time");
  fireEvent.change(startsTime, { target: { value: "99" } });
  fireEvent.keyDown(startsTime, { key: "Enter", ctrlKey: true });
  expect(overlay()).toBeTruthy();
  expect(startsTime.getAttribute("aria-invalid")).toBe("true");

  fireEvent.change(startsTime, { target: { value: "10:30" } });
  fireEvent.change(startsDate, { target: { value: "09.12.2026" } });
  fireEvent.keyDown(startsDate, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(overlay()).toBeNull());
  expect(screen.getByRole("region", { name: "Timeline" }).textContent).toContain("Validated event");
});

it("opens MonthView events in details and edit modes without creating day events", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Month event" },
  });

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());

  const monthView = screen.getByRole("region", {
    name: "Month calendar",
  });

  const eventButton = monthView.querySelector(".month-view__event");

  if (!(eventButton instanceof HTMLButtonElement)) {
    throw new Error("MonthView event button was not rendered.");
  }

  fireEvent.click(eventButton);

  expect(await findDetails()).toBeTruthy();

  expect(screen.queryByLabelText("Event title")).toBeNull();

  fireEvent.doubleClick(eventButton);

  expect(await screen.findByLabelText("Event title")).toBeTruthy();

  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Month event");
});

it("keeps a clean Escape path and exposes event controls without nested buttons", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "One event" },
  });

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());

  await waitFor(() => expect(document.activeElement?.getAttribute("data-gesture")).toBe("event"));

  const monthView = screen.getByRole("region", {
    name: "Month calendar",
  });

  expect(monthView.querySelector(".month-view__day button button")).toBeNull();
});

it("keeps DatePicker Escape and Vim keys inside the picker", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const dateInput = screen.getByLabelText("Starts date");

  expectEditorMode("insert");

  dateInput.focus();
  fireEvent.keyDown(dateInput, { key: "ArrowDown" });

  const picker = await screen.findByRole("dialog", {
    name: "Starts date date picker",
  });

  fireEvent.keyDown(document.activeElement!, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();

  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();

  expect(picker).toBeTruthy();

  pressEscape();

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: "Starts date date picker",
      }),
    ).toBeNull();
  });

  expectEditorMode("insert");

  await waitFor(() => {
    expect(document.activeElement).toBe(dateInput);
  });

  pressEscape();

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();

  pressEscape();

  expect(overlay()).toBeNull();
});

it("opens and closes DatePicker in Normal mode without leaving the editor", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const dateInput = screen.getByLabelText("Starts date");

  dateInput.focus();

  expect(dateInput.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(dateInput, { key: "Enter" });

  expect(
    await screen.findByRole("dialog", {
      name: "Starts date date picker",
    }),
  ).toBeTruthy();

  expectEditorMode("normal");

  pressEscape();

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: "Starts date date picker",
      }),
    ).toBeNull();
  });

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();

  await waitFor(() => {
    expect(document.activeElement).toBe(dateInput);
  });

  pressEscape();

  expect(overlay()).toBeNull();
});

it("opens and closes TimePicker in Normal mode without leaving the editor", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const timeInput = screen.getByLabelText("Starts time");

  timeInput.focus();

  expect(timeInput.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(timeInput, { key: "Enter" });

  expect(await screen.findByRole("listbox")).toBeTruthy();

  expectEditorMode("normal");

  pressEscape();

  await waitFor(() => {
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();
  expect(document.activeElement).toBe(timeInput);

  pressEscape();

  expect(overlay()).toBeNull();
});

it.each([
  ["Starts date", "31.02.2026"],
  ["Ends date", "31.02.2026"],
  ["Starts time", "99:99"],
  ["Ends time", "99:99"],
])("prevents direct changes to %s in Normal mode", (label, invalidValue) => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);
  const originalValue = input.value;

  expect(input.getAttribute("aria-readonly")).toBe("true");

  fireEvent.change(input, {
    target: { value: invalidValue },
  });

  expect(input.value).toBe(originalValue);

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();
});

it("keeps the selected calendar when creating an all-day event", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const startDate = getDateKey(getToday());
  const inclusiveEndDate = addCalendarDays(startDate, 1);

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendars} />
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
      <CalendarScreen repository={repository} calendarRepository={calendars} />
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

it("creates an all-day event with ga in the selected writable calendar", async () => {
  const repository = createMemoryEventRepository();
  const calendars = createMemoryCalendarRepository();
  const work = await calendars.createLocal("Work", "#2864a8");
  const date = getDateKey(getToday());

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendars} />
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

it("preserves invalid time input when ga would hide the time fields", () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Invalid time" } });
  const endTime = screen.getByLabelText<HTMLInputElement>("Ends time");
  fireEvent.change(endTime, { target: { value: "99" } });
  expect(endTime.checkValidity()).toBe(false);

  fireEvent.keyDown(endTime, { key: "g" });
  fireEvent.keyDown(endTime, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("99");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").checkValidity()).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  expect(create).not.toHaveBeenCalled();
});

it("keeps invalid date drafts intact when ga changes the form to all-day", () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Invalid date" } });
  const startDate = screen.getByLabelText<HTMLInputElement>("Starts date");
  fireEvent.change(startDate, { target: { value: "31.02.2026" } });
  pressEscape();
  const title = screen.getByLabelText("Event title");
  fireEvent.keyDown(title, { key: "g" });
  fireEvent.keyDown(title, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe("true");
  expect(startDate.value).toBe("31.02.2026");
  expect(startDate.checkValidity()).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  expect(create).not.toHaveBeenCalled();
  expect(startDate.value).toBe("31.02.2026");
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
      <CalendarScreen repository={repository} calendarRepository={calendars} />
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

it("cancels ga before an Escape can close a new editor and clears the pending hint", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  expectEditorMode("normal");
  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });

  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("g");
  pressEscape();

  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");

  pressEscape();
  expect(overlay()).toBeNull();
});

it("does not carry a pending sequence into a reopened editor", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const firstTitle = screen.getByLabelText("Event title");
  firstTitle.focus();
  fireEvent.keyDown(firstTitle, { key: "g" });
  pressEscape();
  pressEscape();
  expect(overlay()).toBeNull();

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const nextTitle = screen.getByLabelText("Event title");
  nextTitle.focus();
  fireEvent.keyDown(nextTitle, { key: "a" });

  expectEditorMode("insert");
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
});

it("cancels ga before returning an existing event editor to details", async () => {
  const { row, update } = await renderWithEvent();
  fireEvent.click(row);
  await findDetails();
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  pressEscape();

  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });
  pressEscape();

  expect(screen.getByRole("dialog", { name: "Edit event" })).toBeTruthy();
  expectEditorMode("normal");
  pressEscape();
  expect(await findDetails()).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});

it("clears pending ga on field focus change and keeps nested pickers in control", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });
  act(() => screen.getByLabelText("Location").focus());

  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");
  fireEvent.keyDown(screen.getByLabelText("Location"), { key: "a" });
  expectEditorMode("insert");

  pressEscape();
  const startDate = screen.getByLabelText("Starts date");
  fireEvent.keyDown(startDate, { key: "Enter" });
  fireEvent.keyDown(startDate, { key: "g" });
  fireEvent.keyDown(startDate, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(screen.getByRole("dialog", { name: "Starts date date picker" })).toBeTruthy();
  const allDay = screen.getByRole("switch", { name: "All day" });

  pressEscape();
  const startTime = screen.getByLabelText("Starts time");
  fireEvent.keyDown(startTime, { key: "Enter" });
  const timePicker = await screen.findByRole("listbox", { name: "Starts time picker" });
  fireEvent.keyDown(startTime, { key: "g" });
  fireEvent.keyDown(startTime, { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(timePicker).toBeTruthy();

  pressEscape();
  const calendar = screen.getByRole("combobox", { name: "Calendar" });
  fireEvent.keyDown(calendar, { key: "Enter" });
  await screen.findByRole("option", { name: "Personal" });
  fireEvent.keyDown(calendar, { key: "g" });
  fireEvent.keyDown(calendar, { key: "a" });
  expect(allDay.getAttribute("aria-checked")).toBe("false");
});

it.each(["Starts time", "Ends time"])("keeps valid focus when ga hides %s", (label) => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const time = screen.getByLabelText(label);
  time.focus();
  fireEvent.keyDown(time, { key: "g" });
  fireEvent.keyDown(time, { key: "a" });

  const allDay = screen.getByRole("switch", { name: "All day" });
  expect(allDay.getAttribute("aria-checked")).toBe("true");
  expect(document.activeElement).toBe(allDay);
  expect(document.activeElement).not.toBe(document.body);
  expect(screen.queryByLabelText(label)).toBeNull();
});

it("rejects and retains an invalid chronological range before retrying", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Range check" },
  });
  fireEvent.change(screen.getByLabelText("Ends time"), {
    target: { value: "08:59" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "End time must be after start time.",
  );
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Range check");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("08:59");
  expect(create).not.toHaveBeenCalled();
  expect(overlay()).not.toBeNull();

  fireEvent.change(screen.getByLabelText("Ends time"), {
    target: { value: "09:30" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());
  expect(await repository.list()).toHaveLength(1);
});

it.each(["Event title", "Location", "Description"])(
  "rejects direct %s edits in Normal mode",
  (label) => {
    render(
      <PreferencesProvider>
        <CalendarScreen repository={createMemoryEventRepository()} />
      </PreferencesProvider>,
    );

    fireEvent.keyDown(window, { key: "a" });
    pressEscape();

    const input = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>(label);
    const previousValue = input.value;
    fireEvent.change(input, { target: { value: "Blocked edit" } });

    expect(input.value).toBe(previousValue);
    expectEditorMode("normal");
  },
);

it("does not run global view shortcuts from a date property control", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  const dateTrigger = screen.getByLabelText("Starts date");
  dateTrigger.focus();
  fireEvent.keyDown(dateTrigger, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();
});

it("keeps calendar shortcuts out of the editor and restores them after dismissal", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  expectEditorMode("normal");

  const title = screen.getByLabelText("Event title");
  for (const key of ["d", "w", "m", "e", "x", "g", "g", ":", "h", "j", "k", "l"]) {
    fireEvent.keyDown(title, { key });
  }
  fireEvent.keyDown(screen.getByLabelText("Location"), { key: "h" });
  fireEvent.keyDown(window, { key: "w" });
  fireEvent.keyDown(document, { key: "m" });
  fireEvent.keyDown(screen.getByRole("button", { name: "Previous month" }), { key: "d" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Day calendar" })).toBeNull();
  expect(overlay()).not.toBeNull();
  expectEditorMode("command");

  const editorCommand = screen.getByRole("combobox", { name: "Command" });
  expect(editorCommand.closest("form")?.getAttribute("data-keyboard-context")).toBe("event-editor");
  expect(screen.queryByRole("combobox", { name: "Calendar command" })).toBeNull();
  fireEvent.change(editorCommand, { target: { value: "today" } });
  fireEvent.keyDown(editorCommand, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(overlay()).not.toBeNull();
  expect(screen.getByText("Unknown command: today")).toBeTruthy();

  fireEvent.keyDown(editorCommand, { key: "Escape" });
  expectEditorMode("normal");

  fireEvent.keyDown(title, { key: "a" });
  expectEditorMode("insert");
  expect(overlay()).not.toBeNull();
  pressEscape();
  expectEditorMode("normal");

  const dateInput = screen.getByLabelText("Starts date");
  dateInput.focus();
  fireEvent.keyDown(dateInput, { key: "Enter" });
  const picker = await screen.findByRole("dialog", { name: "Starts date date picker" });
  const dateButton = within(picker)
    .getAllByRole("button")
    .find((button) => /\d{2}\.\d{2}\.\d{4}$/.test(button.getAttribute("aria-label") ?? ""));
  if (!dateButton) {
    throw new Error("Expected a date choice in the open picker.");
  }
  fireEvent.keyDown(dateButton, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expectEditorMode("normal");

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Starts date date picker" })).toBeNull(),
  );
  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");

  pressEscape();
  expect(overlay()).toBeNull();

  fireEvent.keyDown(window, { key: ":" });
  const calendarCommand = screen.getByRole("combobox", { name: "Calendar command" });
  fireEvent.change(calendarCommand, { target: { value: "week" } });
  fireEvent.keyDown(calendarCommand, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Week calendar" })).toBeTruthy();
});

it("shows editor-only status hints and restores calendar hints after closing", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  expect(screen.getByText("INSERT")).toBeTruthy();
  expect(screen.getByText("EDITOR")).toBeTruthy();
  expect(screen.getByText("Next field")).toBeTruthy();

  pressEscape();
  expect(screen.getByText("NORMAL")).toBeTruthy();
  expect(screen.getByText("EDITOR")).toBeTruthy();
  expect(screen.getByText("Move")).toBeTruthy();
  expect(screen.queryByText("New")).toBeNull();

  pressEscape();
  expect(screen.queryByText("EDITOR")).toBeNull();
  expect(screen.getByText("New")).toBeTruthy();
});

it("creates an event from a tapped time slot", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "d" });
  const column = document.querySelector('[data-pager-current] [data-gesture="slot"]')!;
  fireEvent.pointerDown(column, { pointerType: "touch", pointerId: 1, clientX: 100 });
  fireEvent.pointerUp(column, { pointerType: "touch", pointerId: 1, clientX: 100 });
  fireEvent.click(screen.getByRole("button", { name: /^New event on / }));

  expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("00:00");
});

it("submits a draft only once", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Once" } });
  const form = screen.getByLabelText("Event title").closest("form")!;
  act(() => {
    form.requestSubmit();
    form.requestSubmit();
  });

  await waitFor(() => expect(overlay()).toBeNull());
  expect(screen.getByRole("region", { name: "Timeline" }).querySelectorAll("li")).toHaveLength(1);
});

it("shows the floating create button on compact layouts and hides it while editing", () => {
  stubCompactLayout();
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  const fabs = () => document.querySelectorAll('button[aria-label="New event"]');
  expect(fabs()).toHaveLength(1);

  fireEvent.click(fabs()[0]);
  expect(screen.getByLabelText("Event title")).toBeTruthy();
  expect(fabs()).toHaveLength(0);
});

it("opens event actions after a long press on an event", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Held" } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());

  vi.useFakeTimers();
  const event = document.querySelector('[data-pager-current] [data-gesture="event"]')!;
  fireEvent.pointerDown(event, { pointerType: "touch", pointerId: 1, clientX: 100 });
  act(() => {
    vi.advanceTimersByTime(600);
  });
  fireEvent.pointerUp(event, { pointerType: "touch", pointerId: 1, clientX: 100 });
  act(() => {
    vi.advanceTimersByTime(400);
  });
  vi.useRealTimers();

  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete event" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Delete “Held”?");
});

it("discards a new draft on an outside click without writing", async () => {
  const { create } = await renderWithEvent();

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Draft" } });
  await clickOutside();

  expect(overlay()).toBeNull();
  expect(create).not.toHaveBeenCalled();
});

it("keeps the stored event when edits are dismissed by an outside click", async () => {
  const { repository, update, row } = await renderWithEvent();

  fireEvent.click(row);
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Changed" } });
  await clickOutside();

  expect(overlay()).toBeNull();
  expect(update).not.toHaveBeenCalled();
  expect((await repository.list())[0].title).toBe("Stored");
});

it("loads the shared stored-event fixture across a month boundary", async () => {
  const { date, row } = await renderWithEvent("2026-11-30");

  expect(date).toBe("2026-11-30");
  expect(row.textContent).toContain("Stored");
});

it("shows a live draft block while creating and removes it on cancel", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "w" });
  fireEvent.keyDown(window, { key: "a" });
  const draft = () => document.querySelector("[data-pager-current] [data-event-draft]");

  expect(draft()?.textContent).toContain("New event");
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Standup" } });
  expect(draft()?.textContent).toContain("Standup");

  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(draft()).toBeNull();
});

it("keeps a Month View all-day draft in the event flow and reserves its row", async () => {
  const repository = createMemoryEventRepository();
  const date = getDateKey(getToday());

  for (let index = 0; index < 4; index += 1) {
    await repository.create({
      title: `Event ${index}`,
      startsAt: localDateTimeToIso(date, `${String(9 + index).padStart(2, "0")}:00`),
      endsAt: localDateTimeToIso(date, `${String(10 + index).padStart(2, "0")}:00`),
    });
  }

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "m" });
  await waitFor(() =>
    expect(
      document.querySelectorAll(`[data-pager-current] .month-view__event-layer .month-view__event`),
    ).toHaveLength(3),
  );
  fireEvent.keyDown(window, { key: "V", shiftKey: true });
  fireEvent.keyDown(window, { key: "a" });

  const day = document.querySelector<HTMLElement>(
    `[data-pager-current] .month-view__day[data-date="${date}"]`,
  );
  const draft = document.querySelector("[data-pager-current] .month-view__draft");
  const events = document.querySelectorAll(
    "[data-pager-current] .month-view__event-layer .month-view__event",
  );

  expect(draft).toBeTruthy();
  expect(draft?.parentElement).toBe(
    draft?.closest(".month-view__week")?.querySelector(".month-view__draft-layer"),
  );
  expect(events).toHaveLength(2);
  expect(within(day!).getByRole("button", { name: new RegExp("2 more events") })).toBeTruthy();
});

it("hides the Escape hint while a Vim sequence owns Escape", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  const cancel = screen.getByRole("button", { name: "Cancel" });
  expect(cancel.querySelector("kbd")).toBeTruthy();

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "g" });
  expect(cancel.querySelector("kbd")).toBeNull();

  pressEscape();
  expect(cancel.querySelector("kbd")).toBeTruthy();
});

it("opens details from the Timeline, edits in the same overlay and restores focus", async () => {
  const { row } = await renderWithEvent();

  fireEvent.click(row);

  const surface = await findDetails();

  expect(document.activeElement && surface.contains(document.activeElement)).toBe(true);

  fireEvent.keyDown(document.activeElement!, {
    key: "e",
  });

  expect(screen.getByRole("dialog", { name: "Edit event" })).toBe(surface);

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  expect(document.activeElement).toBe(title);
  expect(title.value).toBe("Stored");
  expect(title.selectionStart).toBe(0);
  expect(title.selectionEnd).toBe(title.value.length);
  expectEditorMode("insert");

  pressEscape();

  expectEditorMode("normal");
  expect(screen.getByRole("dialog", { name: "Edit event" })).toBe(surface);

  pressEscape();

  expect(await findDetails()).toBe(surface);
  expect(screen.queryByLabelText("Event title")).toBeNull();

  pressEscape();

  await waitFor(() => {
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(row);
  });
});

it("keeps the editor and its values when saving fails", async () => {
  const { create } = await renderWithEvent();
  create.mockRejectedValueOnce(new Error("disk"));

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Retry me" } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Retry me");

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());
  expect(create).toHaveBeenCalledTimes(2);
});

it("blocks dismissal while a save is in flight", async () => {
  const { create, createImplementation, repository } = await renderWithEvent();

  let releaseSave!: () => void;
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });

  create.mockImplementationOnce(async (input) => {
    await saveGate;
    return createImplementation(input);
  });

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Slow" } });
  const title = screen.getByLabelText("Event title");
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true });
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true, repeat: true });
  fireEvent.submit(title.closest("form")!);

  await clickOutside();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "g" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "a" });

  expect(overlay()).not.toBeNull();
  expect(create).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );

  await act(async () => {
    releaseSave();
    await saveGate;
  });

  await waitFor(() => expect(overlay()).toBeNull());
  expect(await repository.list()).toHaveLength(2);
});

it("uses a sheet dialog with the same editor on compact layouts", () => {
  stubCompactLayout();
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.click(document.querySelector('button[aria-label="New event"]')!);

  const sheet = screen.getByRole("dialog", { name: "New event" });
  expect(sheet.className).toContain("ds-sheet-enter");
  expect(sheet.contains(screen.getByLabelText("Event title"))).toBe(true);

  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "g" });
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe("true");
});

it("preserves editor values when switching between Normal and Insert modes", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  expectEditorMode("insert");

  fireEvent.change(title, {
    target: { value: "Meeting" },
  });

  pressEscape();

  expectEditorMode("normal");
  expect(document.activeElement).toBe(title);
  expect(title.getAttribute("aria-readonly")).toBe("true");

  fireEvent.change(title, {
    target: { value: "Unexpected change" },
  });

  expect(title.value).toBe("Meeting");

  fireEvent.keyDown(title, { key: "i" });

  expectEditorMode("insert");
  expect(title.getAttribute("aria-readonly")).not.toBe("true");

  fireEvent.change(title, {
    target: { value: "Updated meeting" },
  });

  expect(title.value).toBe("Updated meeting");

  pressEscape();

  expectEditorMode("normal");
  expect(title.value).toBe("Updated meeting");
  expect(overlay()).not.toBeNull();
});

it("returns to event details without persisting cancelled edits", async () => {
  const { repository, update, row } = await renderWithEvent();

  fireEvent.click(row);

  await findDetails();

  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  expectEditorMode("insert");

  fireEvent.change(title, {
    target: { value: "Unsaved change" },
  });

  pressEscape();

  expectEditorMode("normal");

  pressEscape();

  const details = await findDetails();

  expect(within(details).getByRole("heading", { name: "Stored" })).toBeTruthy();

  expect(update).not.toHaveBeenCalled();
  expect((await repository.list())[0].title).toBe("Stored");

  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));

  expectEditorMode("insert");
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Stored");
});

it("uses ordinary Escape behavior when Vim mode is disabled", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  title.focus();

  expect(title.getAttribute("aria-readonly")).not.toBe("true");

  fireEvent.change(title, {
    target: { value: "Regular editing" },
  });

  expect(title.value).toBe("Regular editing");

  pressEscape();

  expect(overlay()).toBeNull();
});

it.each([
  ["Starts time", "10:30"],
  ["Ends time", "14:30"],
])("selects a value from %s in Normal mode", async (label, value) => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);

  input.focus();

  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(input.value).not.toBe(value);

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("listbox", {
    name: `${label} picker`,
  });

  fireEvent.click(within(picker).getByRole("option", { name: value }));

  await waitFor(() => {
    expect(
      screen.queryByRole("listbox", {
        name: `${label} picker`,
      }),
    ).toBeNull();

    expect(input.value).toBe(value);
    expect(document.activeElement).toBe(input);
  });

  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(overlay()).not.toBeNull();
});

it("selects a time using keyboard navigation in Normal mode", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>("Starts time");
  const originalValue = input.value;

  input.focus();

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("listbox", {
    name: "Starts time picker",
  });

  const originalActiveId = input.getAttribute("aria-activedescendant");

  expect(originalActiveId).toBeTruthy();

  fireEvent.keyDown(input, { key: "ArrowDown" });

  const activeId = input.getAttribute("aria-activedescendant");

  expect(activeId).toBeTruthy();
  expect(activeId).not.toBe(originalActiveId);

  const activeOption = within(picker)
    .getAllByRole("option")
    .find((option) => option.id === activeId);

  expect(activeOption).toBeTruthy();

  const expectedValue = activeOption?.textContent;

  fireEvent.keyDown(input, { key: "Enter" });

  await waitFor(() => {
    expect(
      screen.queryByRole("listbox", {
        name: "Starts time picker",
      }),
    ).toBeNull();

    expect(input.value).toBe(expectedValue);
  });

  expect(input.value).not.toBe(originalValue);
  expect(document.activeElement).toBe(input);
  expectEditorMode("normal");
});

it.each(["Starts date", "Ends date"])("selects a value from %s in Normal mode", async (label) => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);
  const originalValue = input.value;

  input.focus();

  expect(input.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("dialog", {
    name: `${label} date picker`,
  });

  const dates = within(picker)
    .getAllByRole("button")
    .filter(
      (button): button is HTMLButtonElement =>
        button instanceof HTMLButtonElement &&
        !button.disabled &&
        button.getAttribute("aria-disabled") !== "true" &&
        /\d{2}\.\d{2}\.\d{4}$/.test(button.getAttribute("aria-label") ?? ""),
    );

  const target = dates.find(
    (button) => !button.getAttribute("aria-label")?.endsWith(originalValue),
  );

  if (!target) {
    throw new Error("No alternative selectable date was found.");
  }

  const expectedValue = target.getAttribute("aria-label")?.match(/\d{2}\.\d{2}\.\d{4}$/)?.[0];

  expect(expectedValue).toBeTruthy();

  fireEvent.click(target);

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: `${label} date picker`,
      }),
    ).toBeNull();

    expect(input.value).toBe(expectedValue);
    expect(document.activeElement).toBe(input);
  });

  expect(input.value).not.toBe(originalValue);
  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(overlay()).not.toBeNull();
});

it.each([
  ["Insert", "Ctrl", { ctrlKey: true }],
  ["Insert", "Cmd", { metaKey: true }],
  ["Normal", "Ctrl", { ctrlKey: true }],
  ["Normal", "Cmd", { metaKey: true }],
] as const)("saves a complete event from %s mode using %s+Enter", async (mode, _, modifier) => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  fireEvent.change(title, {
    target: { value: "Keyboard meeting" },
  });

  fireEvent.change(screen.getByLabelText("Location"), {
    target: { value: "Office" },
  });

  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "Meeting notes" },
  });

  const startsDate = screen.getByLabelText("Starts date");
  fireEvent.change(startsDate, { target: { value: "09.12.2026" } });
  fireEvent.keyDown(startsDate, { key: "Enter" });
  const endsDate = screen.getByLabelText("Ends date");
  fireEvent.change(endsDate, { target: { value: "09.12.2026" } });
  fireEvent.keyDown(endsDate, { key: "Enter" });
  fireEvent.change(screen.getByLabelText("Starts time"), { target: { value: "11:30" } });
  fireEvent.change(screen.getByLabelText("Ends time"), { target: { value: "12:45" } });

  if (mode === "Normal") {
    pressEscape();
  }

  expectEditorMode(mode === "Normal" ? "normal" : "insert");
  title.focus();

  fireEvent.keyDown(title, {
    key: "Enter",
    ...modifier,
  });

  fireEvent.keyDown(title, {
    key: "Enter",
    repeat: true,
    ...modifier,
  });

  await waitFor(() => {
    expect(overlay()).toBeNull();
  });

  expect(create).toHaveBeenCalledTimes(1);

  const events = await repository.list();

  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    calendarId: "local-personal",
    title: "Keyboard meeting",
    location: "Office",
    description: "Meeting notes",
    startsAt: localDateTimeToIso("2026-12-09", "11:30"),
    endsAt: localDateTimeToIso("2026-12-09", "12:45"),
  });
});

it.each([
  ["insert", ""],
  ["insert", "   "],
  ["normal", ""],
  ["normal", "   "],
] as const)("rejects an empty title in %s mode (%j)", (mode, value) => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  fireEvent.change(title, {
    target: { value },
  });

  if (mode === "normal") {
    pressEscape();
  }

  expectEditorMode(mode);

  fireEvent.keyDown(title, {
    key: "Enter",
    ctrlKey: true,
  });

  expect(overlay()).not.toBeNull();
  expect(create).not.toHaveBeenCalled();
  expectEditorMode(mode);

  expect(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "Create event",
    }).disabled,
  ).toBe(true);
});

it.each([
  ["Starts date", "31.02.2026"],
  ["Ends date", "31.02.2026"],
  ["Starts time", "99:99"],
  ["Ends time", "99:99"],
])("does not save an invalid %s after entering Normal mode", (label, value) => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Invalid event" },
  });

  const input = screen.getByLabelText<HTMLInputElement>(label);

  input.focus();

  fireEvent.change(input, {
    target: { value },
  });

  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.checkValidity()).toBe(false);

  pressEscape();

  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.checkValidity()).toBe(false);

  fireEvent.keyDown(input, {
    key: "Enter",
    ctrlKey: true,
  });

  expect(create).not.toHaveBeenCalled();
  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
});

it.each(["Starts date", "Ends date", "Starts time", "Ends time"])(
  "retains an invalid %s draft when focus changes before the mode transition",
  (label) => {
    render(
      <PreferencesProvider>
        <CalendarScreen repository={createMemoryEventRepository()} />
      </PreferencesProvider>,
    );

    fireEvent.keyDown(window, { key: "a" });
    const input = screen.getByLabelText<HTMLInputElement>(label);
    const invalidValue = label.endsWith("date") ? "31.02.2026" : "99";
    fireEvent.change(input, { target: { value: invalidValue } });
    expect(input.checkValidity()).toBe(false);

    screen.getByLabelText("Event title").focus();
    pressEscape();

    expectEditorMode("normal");
    expect(input.value).toBe(invalidValue);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.checkValidity()).toBe(false);
  },
);
