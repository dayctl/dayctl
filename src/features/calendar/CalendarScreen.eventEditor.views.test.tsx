import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { getDateKey, getToday } from "../../shared/calendarDate";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  expectEditorMode,
  findDetails,
  overlay,
  pressEscape,
  renderWithEvent,
} from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("creates an event from a tapped time slot", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "d" });
  const column = document.querySelector('[data-pager-current] [data-gesture="slot"]')!;
  fireEvent.pointerDown(column, { pointerType: "touch", pointerId: 1, clientX: 100 });
  fireEvent.pointerUp(column, { pointerType: "touch", pointerId: 1, clientX: 100 });
  fireEvent.click(screen.getByRole("button", { name: /^New event on / }));

  expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("00:00");
});

it("opens event actions after a long press on an event", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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

it("loads the shared stored-event fixture across a month boundary", async () => {
  const { date, row } = await renderWithEvent("2026-11-30");

  expect(date).toBe("2026-11-30");
  expect(row.textContent).toContain("Stored");
});

it("shows a live draft block while creating and removes it on cancel", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
      <WorkspaceScreen repository={repository} />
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
