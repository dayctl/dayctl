import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  expectEditorMode,
  findDetails,
  overlay,
  pressEscape,
  selectCalendarView,
} from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("discards a dirty draft after leaving Insert mode and submits timed events with Ctrl+Enter", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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

it("submits a draft only once", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
      <WorkspaceScreen repository={repository} />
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
