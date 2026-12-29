import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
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
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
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
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
