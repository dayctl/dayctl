import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { CalendarScreen } from "./CalendarScreen";
import {
  expectEditorMode,
  findDetails,
  overlay,
  pressEscape,
  renderWithEvent,
} from "./CalendarScreen.testSupport";

it("creates once with :w, updates the persisted identity, and closes with :wq", async () => {
  const repository = createMemoryEventRepository();
  const calendarRepository = createMemoryCalendarRepository();
  const calendar = await calendarRepository.createLocal("Work", "#334155");
  const create = vi.spyOn(repository, "create");
  const update = vi.spyOn(repository, "update");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Command draft" },
  });
  const calendarSelect = screen.getByRole("combobox", { name: "Calendar" });
  fireEvent.keyDown(calendarSelect, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "Work" }));
  pressEscape();
  await new Promise((resolve) => setTimeout(resolve, 50));

  const openCommand = () => {
    const title = screen.getByLabelText<HTMLInputElement>("Event title");
    title.focus();
    fireEvent.keyDown(title, { key: ":" });
    return screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  };
  const firstCommand = openCommand();
  fireEvent.change(firstCommand, { target: { value: "w" } });
  fireEvent.keyDown(firstCommand, { key: "Enter" });

  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByText("Event saved.")).toBeTruthy());
  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Event title")));

  const [created] = await repository.list();
  expect(created?.title).toBe("Command draft");
  expect(created?.calendarId).toBe(calendar.id);
  expect(created?.id).toBeTruthy();

  const title = screen.getByLabelText("Event title");
  fireEvent.keyDown(title, { key: "i" });
  fireEvent.change(title, { target: { value: "Updated command draft" } });
  pressEscape();
  const secondCommand = openCommand();
  fireEvent.change(secondCommand, { target: { value: "w" } });
  fireEvent.keyDown(secondCommand, { key: "Enter" });

  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(update.mock.calls[0]?.[0]).toBe(created?.id);

  const description = screen.getByLabelText("Description");
  description.focus();
  fireEvent.keyDown(description, { key: "i" });
  fireEvent.change(description, { target: { value: "Saved description" } });
  pressEscape();
  const finalCommand = openCommand();
  fireEvent.change(finalCommand, { target: { value: "wq" } });
  fireEvent.keyDown(finalCommand, { key: "Enter" });

  await waitFor(() => expect(overlay()).toBeNull());
  expect(create).toHaveBeenCalledOnce();
  expect(update).toHaveBeenCalledTimes(2);
  expect(update.mock.calls.every(([id]) => id === created?.id)).toBe(true);

  const events = await repository.list();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    id: created?.id,
    title: "Updated command draft",
    description: "Saved description",
    calendarId: calendar.id,
  });
});

it("protects dirty drafts with :q and lets :q! discard only the current draft", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Unsaved" },
  });
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const command = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(command, { target: { value: "q" } });
  fireEvent.keyDown(command, { key: "Enter" });

  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
  expect(screen.getByText("No write since last change (add ! to override).")).toBeTruthy();
  expect(create).not.toHaveBeenCalled();

  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const discard = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(discard, { target: { value: "q!" } });
  fireEvent.keyDown(discard, { key: "Enter" });

  await waitFor(() => expect(overlay()).toBeNull());
  expect(create).not.toHaveBeenCalled();
  expect(await repository.list()).toEqual([]);
});

it("keeps an unchanged existing event without writing for :w and :q closes it", async () => {
  const { update, row } = await renderWithEvent();
  fireEvent.click(row);
  await findDetails();
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  await screen.findByRole("dialog", { name: "Edit event" });
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const command = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(command, { target: { value: "w" } });
  fireEvent.keyDown(command, { key: "Enter" });

  expect(update).not.toHaveBeenCalled();
  expect(overlay()).not.toBeNull();
  expect(screen.getByText("No changes to save.")).toBeTruthy();

  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const quit = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(quit, { target: { value: "q" } });
  fireEvent.keyDown(quit, { key: "Enter" });
  expect(await findDetails()).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});

it("opens and cancels editor command mode from eligible controls with focus restoration", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  const targets = [
    ["title", () => screen.getByLabelText<HTMLInputElement>("Event title")],
    ["date", () => screen.getByLabelText("Starts date")],
    ["time", () => screen.getByLabelText("Starts time")],
    ["calendar", () => screen.getByRole("combobox", { name: "Calendar" })],
    ["all day", () => screen.getByRole("switch", { name: "All day" })],
    ["footer", () => screen.getByRole("button", { name: "Cancel" })],
  ] as const;

  for (const [label, getTarget] of targets) {
    const target = getTarget();
    target.focus();
    fireEvent.keyDown(target, { key: ":" });
    const commandInput = screen.queryByRole<HTMLInputElement>("combobox", { name: "Command" });
    if (!commandInput) throw new Error(`Command mode did not open from ${label}.`);
    expect(commandInput).toBeTruthy();
    expect(document.activeElement).toBe(commandInput);
    fireEvent.keyDown(commandInput, { key: "Escape" });
    expectEditorMode("normal");
    expect(document.activeElement).toBe(
      target.isConnected ? target : screen.getByLabelText("Event title"),
    );
  }

  const title = screen.getByLabelText<HTMLInputElement>("Event title");
  fireEvent.change(title, { target: { value: "Locked in command mode" } });
  expect(title.value).toBe("");
});

it("protects invalid picker drafts from :q and invalid :wq, while allowing :q! to discard", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Keep draft" },
  });
  const startDate = screen.getByLabelText<HTMLInputElement>("Starts date");
  fireEvent.change(startDate, { target: { value: "31.02.2026" } });
  pressEscape();

  const enterCommand = (value: string) => {
    fireEvent.keyDown(startDate, { key: ":" });
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: "Enter" });
  };

  enterCommand("q");
  expect(overlay()).not.toBeNull();
  expect(screen.getByText("No write since last change (add ! to override).")).toBeTruthy();
  expect(create).not.toHaveBeenCalled();

  enterCommand("wq");
  expect(overlay()).not.toBeNull();
  expect(startDate.value).toBe("31.02.2026");
  expect(startDate.checkValidity()).toBe(false);
  expect(create).not.toHaveBeenCalled();

  enterCommand("q!");
  await waitFor(() => expect(overlay()).toBeNull());
  expect(create).not.toHaveBeenCalled();
  expect(await repository.list()).toEqual([]);
});

it("retains a saved event when :q! discards only later edits", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Saved before discard" },
  });
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const save = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(save, { target: { value: "w" } });
  fireEvent.keyDown(save, { key: "Enter" });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  const [persisted] = await repository.list();

  const title = screen.getByLabelText<HTMLInputElement>("Event title");
  fireEvent.keyDown(title, { key: "i" });
  fireEvent.change(title, { target: { value: "Later unsaved edit" } });
  pressEscape();
  fireEvent.keyDown(title, { key: ":" });
  const discard = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(discard, { target: { value: "q!" } });
  fireEvent.keyDown(discard, { key: "Enter" });
  await waitFor(() => expect(overlay()).toBeNull());

  expect(await repository.list()).toEqual([persisted]);
  expect(create).toHaveBeenCalledOnce();
});

it("keeps a failed :w draft and retries without duplicating its event", async () => {
  const { create, createImplementation, repository } = await renderWithEvent();
  create.mockRejectedValueOnce(new Error("storage unavailable"));

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Retry command save" },
  });
  pressEscape();

  const runWrite = () => {
    fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
    const command = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
    fireEvent.change(command, { target: { value: "w" } });
    fireEvent.keyDown(command, { key: "Enter" });
  };

  runWrite();
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Retry command save");
  expect(overlay()).not.toBeNull();
  expect(await repository.list()).toHaveLength(1);

  create.mockImplementationOnce(createImplementation);
  runWrite();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(overlay()).not.toBeNull();
  expect(await repository.list()).toHaveLength(2);
  expect(
    (await repository.list()).filter((event) => event.title === "Retry command save"),
  ).toHaveLength(1);
});

it("locks command execution and dismissal while :w is in flight", async () => {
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
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Locked command save" },
  });
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: ":" });
  const command = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(command, { target: { value: "w" } });
  fireEvent.keyDown(command, { key: "Enter" });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  fireEvent.keyDown(command, { key: "Enter" });
  fireEvent.keyDown(command, { key: "Escape" });

  expect(create).toHaveBeenCalledOnce();
  expect(overlay()).not.toBeNull();
  await act(async () => {
    releaseSave();
    await saveGate;
  });
  await waitFor(() => expect(screen.getByText("Event saved.")).toBeTruthy());
  expect(await repository.list()).toHaveLength(2);
  expect(
    (await repository.list()).filter((event) => event.title === "Locked command save"),
  ).toHaveLength(1);
});

it("preserves hidden times and event identity when a saved draft switches all-day modes", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  const update = vi.spyOn(repository, "update");
  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "All-day command save" },
  });
  fireEvent.change(screen.getByLabelText("Starts time"), {
    target: { value: "14:30" },
  });
  fireEvent.change(screen.getByLabelText("Ends time"), {
    target: { value: "15:45" },
  });
  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Ends time"), { key: "g" });
  fireEvent.keyDown(screen.getByLabelText("Ends time"), { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("data-state")).toBe(
    "checked",
  );

  fireEvent.keyDown(screen.getByLabelText("All day"), { key: ":" });
  const save = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(save, { target: { value: "w" } });
  fireEvent.keyDown(save, { key: "Enter" });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  const [allDayEvent] = await repository.list();
  expect(allDayEvent?.allDay).toBe(true);

  fireEvent.keyDown(screen.getByRole("switch", { name: "All day" }), { key: "g" });
  fireEvent.keyDown(screen.getByRole("switch", { name: "All day" }), { key: "a" });
  expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("14:30");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("15:45");

  fireEvent.keyDown(screen.getByRole("switch", { name: "All day" }), { key: ":" });
  const saveAndClose = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(saveAndClose, { target: { value: "wq" } });
  fireEvent.keyDown(saveAndClose, { key: "Enter" });
  await waitFor(() => expect(overlay()).toBeNull());

  const events = await repository.list();
  expect(create).toHaveBeenCalledOnce();
  expect(update).toHaveBeenCalledOnce();
  expect(update.mock.calls[0]?.[0]).toBe(allDayEvent?.id);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    id: allDayEvent?.id,
    title: "All-day command save",
  });
  expect(events[0]?.allDay).not.toBe(true);
});
