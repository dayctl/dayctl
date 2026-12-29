import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { expectEditorMode, overlay, pressEscape } from "./CalendarScreen.testSupport";

it("protects dirty drafts with :q and lets :q! discard only the current draft", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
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

it("protects invalid picker drafts from :q and invalid :wq, while allowing :q! to discard", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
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
      <WorkspaceScreen repository={repository} />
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
