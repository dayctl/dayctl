import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { expectEditorMode, overlay, pressEscape } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it.each([
  ["Starts date", "31.02.2026"],
  ["Ends date", "31.02.2026"],
  ["Starts time", "99:99"],
  ["Ends time", "99:99"],
])("prevents direct changes to %s in Normal mode", (label, invalidValue) => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);
  const originalValue = input.value;

  expect(input.getAttribute("aria-readonly")).toBe("true");

  fireEvent.change(input, {
    target: { value: invalidValue },
  });

  expect(input.value).toBe(originalValue);

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();
});

it("rejects and retains an invalid chronological range before retrying", async () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Range check" },
  });
  fireEvent.change(screen.getByLabelText("Ends time"), {
    target: { value: "08:59" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "End time must be after start time.",
  );
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Range check");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("08:59");
  expect(create).not.toHaveBeenCalled();
  expect(overlay()).not.toBeNull();

  fireEvent.change(screen.getByLabelText("Ends time"), {
    target: { value: "09:30" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());
  expect(await repository.list()).toHaveLength(1);
});

it.each(["Event title", "Location", "Description"])(
  "rejects direct %s edits in Normal mode",
  (label) => {
    render(
      <PreferencesProvider>
        <WorkspaceScreen repository={createMemoryEventRepository()} />
      </PreferencesProvider>,
    );

    fireEvent.keyDown(window, { key: "a" });
    pressEscape();

    const input = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>(label);
    const previousValue = input.value;
    fireEvent.change(input, { target: { value: "Blocked edit" } });

    expect(input.value).toBe(previousValue);
    expectEditorMode("normal");
  },
);

it("does not run global view shortcuts from a date property control", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  const dateTrigger = screen.getByLabelText("Starts date");
  dateTrigger.focus();
  fireEvent.keyDown(dateTrigger, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();
});

it.each([
  ["insert", ""],
  ["insert", "   "],
  ["normal", ""],
  ["normal", "   "],
] as const)("rejects an empty title in %s mode (%j)", (mode, value) => {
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
    target: { value },
  });

  if (mode === "normal") {
    pressEscape();
  }

  expectEditorMode(mode);

  fireEvent.keyDown(title, {
    key: "Enter",
    ctrlKey: true,
  });

  expect(overlay()).not.toBeNull();
  expect(create).not.toHaveBeenCalled();
  expectEditorMode(mode);

  expect(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "Create event",
    }).disabled,
  ).toBe(true);
});
