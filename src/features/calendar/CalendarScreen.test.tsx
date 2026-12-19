import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { CalendarScreen } from "./CalendarScreen";
import { selectCalendarView } from "./CalendarScreen.testSupport";

it("switches between calendar views using the dropdown", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();

  await selectCalendarView("Week");

  expect(screen.getByRole("region", { name: "Week calendar" })).toBeTruthy();

  await selectCalendarView("Day");

  expect(screen.getByRole("region", { name: "Day calendar" })).toBeTruthy();

  await selectCalendarView("Month");

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
});

it("selects a calendar view using a shortcut inside the dropdown", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  const trigger = screen.getByRole("combobox", { name: "Calendar view" });

  fireEvent.keyDown(trigger, { key: "Enter" });

  const menu = await screen.findByRole("listbox");

  fireEvent.keyDown(menu, { key: "w" });

  await waitFor(() => {
    expect(screen.queryByRole("listbox")).toBeNull();

    expect(
      screen.getByRole("region", {
        name: "Week calendar",
      }),
    ).toBeTruthy();
  });
});

it("switches calendar views with global Vim shortcuts", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "d" });

  expect(
    screen.getByRole("region", {
      name: "Day calendar",
    }),
  ).toBeTruthy();

  fireEvent.keyDown(window, { key: "w" });

  expect(
    screen.getByRole("region", {
      name: "Week calendar",
    }),
  ).toBeTruthy();

  fireEvent.keyDown(window, { key: "m" });

  expect(
    screen.getByRole("region", {
      name: "Month calendar",
    }),
  ).toBeTruthy();
});

it.each([
  ["d", "Day"],
  ["w", "Week"],
  ["m", "Month"],
])("selects the %s view from the open dropdown", async (shortcut, label) => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  const trigger = screen.getByRole("combobox", { name: "Calendar view" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = await screen.findByRole("listbox");
  fireEvent.keyDown(menu, { key: shortcut });

  await waitFor(() => {
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("region", { name: `${label} calendar` })).toBeTruthy();
  });
});

it("selects a custom day view by typing its two-key shortcut in the dropdown", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(screen.getByRole("combobox", { name: "Calendar view" }), { key: "Enter" });
  const menu = await screen.findByRole("listbox");
  fireEvent.keyDown(menu, { key: "g" });
  fireEvent.keyDown(menu, { key: "4" });

  expect(screen.getByRole("region", { name: "4 day calendar" })).toBeTruthy();
});

it("shows the effective Standard view shortcuts and ignores Vim letters when Vim mode is off", async () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));
  const trigger = screen.getByRole("combobox", { name: "Calendar view" });

  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = await screen.findByRole("listbox");
  expect(menu.querySelector("kbd")?.textContent).not.toBe("d");
  expect(menu.querySelector("kbd")?.textContent).toMatch(/1/);

  fireEvent.keyDown(menu, { key: "w" });
  expect(screen.getByRole("listbox")).toBe(menu);
  expect(screen.getByRole("option", { name: "Month" }).getAttribute("aria-selected")).toBe("true");
});

it("switches to custom day ranges with g and a number", () => {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  for (const count of [2, 3, 4, 5, 6]) {
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: String(count) });

    expect(screen.getByRole("region", { name: `${count} day calendar` })).toBeTruthy();
    expect(screen.getAllByRole("group", { name: /All-day events for/ })).toHaveLength(count);
  }
});
