import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  findDetails,
  overlay,
  saveAndReopen,
  selectCalendarView,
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
      <WorkspaceScreen repository={repository} />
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

it("opens MonthView events in details and edit modes without creating day events", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
