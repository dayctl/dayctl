import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { AgendaPanel } from "./AgendaPanel";

const native = vi.hoisted(() => ({
  close: vi.fn(() => Promise.resolve()),
  resize: vi.fn(() => Promise.resolve()),
  showMainWindow: vi.fn(() => Promise.resolve()),
  quit: vi.fn(() => Promise.resolve()),
  open: vi.fn(() => Promise.resolve()),
  openSettings: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../platform/tauri/agendaWindow", () => ({
  tauriAgendaWindow: { ...native, subscribeToShown: () => () => undefined },
}));
vi.mock("../../platform/tauri/reminders", () => ({
  tauriReminders: { supported: () => true, open: native.open },
}));
vi.mock("../../platform/tauri/settingsWindow", () => ({
  tauriSettingsWindow: { open: native.openSettings },
}));

function setup(repository = createMemoryEventRepository()) {
  render(
    <PreferencesProvider>
      <AgendaPanel repository={repository} calendarRepository={createMemoryCalendarRepository()} />
    </PreferencesProvider>,
  );
  return repository;
}

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New event" });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("creates an event with the default reminder and opens it in the calendar", async () => {
  const repository = setup();
  expect(await screen.findByText("You’re free for the next 7 days.")).toBeTruthy();

  fireEvent.change(field(), { target: { value: "tomorrow 10:00 Lunch" } });
  fireEvent.submit(field());

  const row = await screen.findByRole("button", { name: /Lunch.*10:00/ });
  const [created] = await repository.list();
  expect(created).toMatchObject({ title: "Lunch", reminders: [10] });
  expect(field().value).toBe("");
  expect(screen.queryByRole("button", { name: "Add event" })).toBeNull();

  fireEvent.click(row);
  expect(native.close).toHaveBeenCalledOnce();
  expect(native.open).toHaveBeenCalledWith({
    eventId: created.id,
    startsAt: created.startsAt,
    allDay: false,
  });
});

it("explains input it cannot use", async () => {
  setup();
  fireEvent.change(field(), { target: { value: "25:99 Lunch" } });
  fireEvent.submit(field());

  expect((await screen.findByRole("alert")).textContent).toMatch(/Use a time such as/);
});

it("reports a failed load and recovers", async () => {
  const repository = createMemoryEventRepository();
  const load = vi.spyOn(repository, "listRange").mockRejectedValueOnce(new Error("locked"));
  setup(repository);

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("You’re free for the next 7 days.")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});

it("moves with the arrow keys, closes with Escape and hands over its actions", async () => {
  setup();
  const panel = screen.getByRole("main", { name: "Upcoming events" });

  fireEvent.keyDown(panel, { key: "ArrowDown" });
  expect(document.activeElement).toBe(field());
  fireEvent.keyDown(field(), { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toBe("Open calendar");
  fireEvent.keyDown(panel, { key: "Escape" });
  expect(native.close).toHaveBeenCalledOnce();

  for (const name of ["Open calendar", "Notification settings", "Settings"]) {
    fireEvent.click(screen.getByRole("button", { name }));
  }
  expect(native.showMainWindow).toHaveBeenCalledOnce();
  expect(native.openSettings.mock.calls).toEqual([["notifications"], []]);

  native.close.mockClear();
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(native.close).not.toHaveBeenCalled();

  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Quit dayctl" }));
  expect(native.quit).toHaveBeenCalledOnce();
});
