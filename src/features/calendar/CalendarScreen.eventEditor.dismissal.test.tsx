import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  clickOutside,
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

it("keeps a clean Escape path and exposes event controls without nested buttons", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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

it("hides the Escape hint while a Vim sequence owns Escape", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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
