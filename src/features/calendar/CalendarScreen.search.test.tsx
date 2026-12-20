import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY, PREFERENCES_VERSION } from "../../app/preferences/preferences";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { CalendarScreen } from "./CalendarScreen";
import { stubCompactLayout } from "./CalendarScreen.testSupport";

it("opens hidden calendar events from search without changing calendar visibility", async () => {
  const calendarRepository = createMemoryCalendarRepository();
  const work = await calendarRepository.createLocal("Work", "#7654a1");
  await calendarRepository.updatePresentation({ id: work.id, visible: false });
  const repository = createMemoryEventRepository();
  await repository.create({
    calendarId: work.id,
    title: "Project review",
    allDay: true,
    startsAt: "2027-01-03",
    endsAt: "2027-01-04",
  });

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );

  fireEvent.click(screen.getAllByRole("button", { name: "Search events" })[0]);
  fireEvent.change(screen.getByRole("combobox", { name: "Search events" }), {
    target: { value: "project" },
  });
  fireEvent.click(await screen.findByRole("option", { name: /Project review.*Hidden calendar/ }));

  expect(await screen.findByRole("dialog", { name: "Event details" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Project review" })).toBeTruthy();
  expect(await calendarRepository.list()).toContainEqual(
    expect.objectContaining({ id: work.id, visible: false }),
  );
});

it("executes a searchable calendar command through the application command path", async () => {
  const repository = createMemoryEventRepository();
  const calendarRepository = createMemoryCalendarRepository();

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  fireEvent.change(screen.getByRole("combobox", { name: "Command palette" }), {
    target: { value: "settings" },
  });
  fireEvent.click(await screen.findByRole("option", { name: "Settings" }));

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull());
  expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
});

it("reopens search after Settings and completes 50 independent command sessions", async () => {
  let time = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "settings" } });
  fireEvent.click(await screen.findByRole("option", { name: "Settings" }));
  expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close settings" }));

  for (let index = 0; index < 50; index += 1) {
    if (index > 0) time += 301;
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByRole("combobox", { name: "Command palette" });
    fireEvent.change(input, { target: { value: "settings" } });
    if (index % 2) {
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.change(input, { target: { value: "shortcuts" } });
      fireEvent.keyDown(input, { key: "Enter" });
    } else {
      fireEvent.click(await screen.findByRole("option", { name: "Settings" }));
    }
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull(),
    );
    expect(
      screen.getByRole("region", { name: index % 2 ? "Other shortcuts" : "Settings" }),
    ).toBeTruthy();
  }
}, 60_000);

it("opens Keyboard shortcuts from the command palette with Vim disabled", async () => {
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: PREFERENCES_VERSION, vimEnabled: false }),
  );
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const input = await screen.findByRole("combobox", { name: "Command palette" });
  fireEvent.change(input, { target: { value: "shortcuts" } });
  fireEvent.keyDown(input, { key: "Enter" });

  expect(await screen.findByRole("region", { name: "Other shortcuts" })).toBeTruthy();
});

it("opens from the platform application shortcut and closes back to calendar focus", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const dialog = await screen.findByRole("dialog", { name: "Command palette" });
  fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Escape" });

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull());
  expect(document.activeElement).toBe(screen.getByRole("main"));
});

it("keeps toolbar search available on compact layouts without a keyboard", async () => {
  stubCompactLayout();
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.click(screen.getAllByRole("button", { name: "Search events" })[0]);

  expect(await screen.findByRole("dialog", { name: "Search events" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Close search" })).toBeTruthy();
});

it("blocks the palette while an event editor is open", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });

  expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull();
  expect(screen.getByLabelText("Event title")).toBeTruthy();
});

it("toggles Settings with its shortcut and ignores a duplicate event", () => {
  let time = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  const press = () => fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  const panel = () => screen.queryByRole("region", { name: "Settings" });

  press();
  press();
  expect(panel()).toBeTruthy();

  time += 400;
  press();
  expect(panel()).toBeNull();
});
