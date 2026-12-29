import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { overlay, pressEscape, renderWithEvent } from "./CalendarScreen.testSupport";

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
      <WorkspaceScreen repository={repository} />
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
