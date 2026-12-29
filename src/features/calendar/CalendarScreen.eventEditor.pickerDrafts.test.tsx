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

it("does not let Ctrl+Enter save invalid picker drafts", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  const title = screen.getByLabelText("Event title");
  fireEvent.change(title, { target: { value: "Validated event" } });

  const startsDate = screen.getByLabelText("Starts date");
  fireEvent.change(startsDate, { target: { value: "31.02.2026" } });
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true });
  expect(overlay()).toBeTruthy();
  expect(startsDate.getAttribute("aria-invalid")).toBe("true");

  const startsTime = screen.getByLabelText("Starts time");
  fireEvent.change(startsTime, { target: { value: "99" } });
  fireEvent.keyDown(startsTime, { key: "Enter", ctrlKey: true });
  expect(overlay()).toBeTruthy();
  expect(startsTime.getAttribute("aria-invalid")).toBe("true");

  fireEvent.change(startsTime, { target: { value: "10:30" } });
  fireEvent.change(startsDate, { target: { value: "09.12.2026" } });
  fireEvent.keyDown(startsDate, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(overlay()).toBeNull());
  expect(screen.getByRole("region", { name: "Timeline" }).textContent).toContain("Validated event");
});

it("preserves invalid time input when ga would hide the time fields", () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Invalid time" } });
  const endTime = screen.getByLabelText<HTMLInputElement>("Ends time");
  fireEvent.change(endTime, { target: { value: "99" } });
  expect(endTime.checkValidity()).toBe(false);

  fireEvent.keyDown(endTime, { key: "g" });
  fireEvent.keyDown(endTime, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("99");
  expect(screen.getByLabelText<HTMLInputElement>("Ends time").checkValidity()).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  expect(create).not.toHaveBeenCalled();
});

it("keeps invalid date drafts intact when ga changes the form to all-day", () => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Invalid date" } });
  const startDate = screen.getByLabelText<HTMLInputElement>("Starts date");
  fireEvent.change(startDate, { target: { value: "31.02.2026" } });
  pressEscape();
  const title = screen.getByLabelText("Event title");
  fireEvent.keyDown(title, { key: "g" });
  fireEvent.keyDown(title, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe("true");
  expect(startDate.value).toBe("31.02.2026");
  expect(startDate.checkValidity()).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  expect(create).not.toHaveBeenCalled();
  expect(startDate.value).toBe("31.02.2026");
});

it.each([
  ["Starts date", "31.02.2026"],
  ["Ends date", "31.02.2026"],
  ["Starts time", "99:99"],
  ["Ends time", "99:99"],
])("does not save an invalid %s after entering Normal mode", (label, value) => {
  const repository = createMemoryEventRepository();
  const create = vi.spyOn(repository, "create");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  fireEvent.change(screen.getByLabelText("Event title"), {
    target: { value: "Invalid event" },
  });

  const input = screen.getByLabelText<HTMLInputElement>(label);

  input.focus();

  fireEvent.change(input, {
    target: { value },
  });

  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.checkValidity()).toBe(false);

  pressEscape();

  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.checkValidity()).toBe(false);

  fireEvent.keyDown(input, {
    key: "Enter",
    ctrlKey: true,
  });

  expect(create).not.toHaveBeenCalled();
  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
});

it.each(["Starts date", "Ends date", "Starts time", "Ends time"])(
  "retains an invalid %s draft when focus changes before the mode transition",
  (label) => {
    render(
      <PreferencesProvider>
        <WorkspaceScreen repository={createMemoryEventRepository()} />
      </PreferencesProvider>,
    );

    fireEvent.keyDown(window, { key: "a" });
    const input = screen.getByLabelText<HTMLInputElement>(label);
    const invalidValue = label.endsWith("date") ? "31.02.2026" : "99";
    fireEvent.change(input, { target: { value: invalidValue } });
    expect(input.checkValidity()).toBe(false);

    screen.getByLabelText("Event title").focus();
    pressEscape();

    expectEditorMode("normal");
    expect(input.value).toBe(invalidValue);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.checkValidity()).toBe(false);
  },
);
