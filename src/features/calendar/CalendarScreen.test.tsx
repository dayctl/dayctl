import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { selectCalendarView } from "./CalendarScreen.testSupport";

it("switches between calendar views using the switch", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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

it("switches calendar views with global Vim shortcuts", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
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

it("offers Day, Week and Month and adds the active custom range", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  const views = () =>
    within(screen.getByRole("group", { name: "Calendar view" }))
      .getAllByRole("button")
      .map((button) => [button.textContent, button.getAttribute("aria-pressed")]);

  expect(views()).toEqual([
    ["Day", "false"],
    ["Week", "false"],
    ["Month", "true"],
  ]);

  fireEvent.keyDown(window, { key: "g" });
  fireEvent.keyDown(window, { key: "4" });

  expect(views()).toEqual([
    ["Day", "false"],
    ["4 days", "true"],
    ["Week", "false"],
    ["Month", "false"],
  ]);
});

it("names the effective shortcut of each view and ignores Vim letters when Vim mode is off", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  const week = screen.getByRole("button", { name: "Week" });

  expect(week.title).toBe("Week (w)");
  fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));
  expect(week.title).toMatch(/2/);

  fireEvent.keyDown(window, { key: "w" });
  expect(week.getAttribute("aria-pressed")).toBe("false");
});

it("switches to custom day ranges with g and a number", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  for (const count of [2, 3, 4, 5, 6]) {
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: String(count) });

    expect(screen.getByRole("region", { name: `${count} day calendar` })).toBeTruthy();
    expect(screen.getAllByRole("group", { name: /All-day events for/ })).toHaveLength(count);
  }
});
