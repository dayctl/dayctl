import { cleanup, fireEvent, screen } from "@testing-library/react";

import { afterEach, expect, it } from "vitest";

import { PREFERENCES_STORAGE_KEY, PREFERENCES_VERSION } from "../../app/preferences/preferences";

import { setup, sectionNames } from "./SettingsPanel.testSupport";

const showAdvanced = () =>
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: PREFERENCES_VERSION, advancedSettings: true }),
  );

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("offers to reveal an advanced search result", () => {
  setup("general");
  const search = () => screen.getByRole("searchbox", { name: "Search settings" });
  const open = () => {
    fireEvent.change(search(), { target: { value: "corner radius" } });
    fireEvent.click(screen.getByRole("button", { name: /Corner radius.*Advanced/ }));
  };

  open();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();

  open();
  fireEvent.click(screen.getByRole("button", { name: "Show advanced settings" }));
  expect(screen.getByRole("heading", { level: 3, name: "Appearance" })).toBeTruthy();
  expect(document.activeElement?.closest("#settings-appearance-radius")).toBeTruthy();
  expect(sectionNames()).toContain("Workspace");
});

it("shows keyboard preferences and shortcuts in the same section", () => {
  setup("keyboard");

  expect(screen.getByRole("region", { name: "Keybindings" })).toBeTruthy();
  expect(screen.getByText("Other shortcuts")).toBeTruthy();
});

it("searches setting aliases and opens the matching control", () => {
  showAdvanced();
  setup("general");
  const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" });

  fireEvent.change(search, { target: { value: "jetbrains mono" } });
  expect(screen.getByRole("status").textContent).toContain("2 results");
  fireEvent.keyDown(search, { key: "Enter", isComposing: true });
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
  expect(search.value).toBe("jetbrains mono");
  const result = screen.getByRole("button", { name: /Interface font(?! size).*Appearance/ });
  fireEvent.click(result);

  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" }).value).toBe(
    "",
  );
  expect(screen.getByRole("heading", { level: 3, name: "Appearance" })).toBeTruthy();
  expect(document.activeElement?.closest("#settings-appearance-font-family")).toBeTruthy();
  expect(
    document
      .getElementById("settings-appearance-font-family")
      ?.classList.contains("settings-search-target"),
  ).toBe(true);
});

it("supports keyboard result navigation and a concise empty state", () => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  setup("general");
  const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" });

  fireEvent.change(search, { target: { value: ":today" } });
  fireEvent.keyDown(search, { key: "ArrowDown" });
  const result = document.activeElement as HTMLButtonElement;
  expect(result.textContent).toContain("Go to today");
  fireEvent.keyDown(result, { key: "Enter" });
  expect(screen.getByRole("heading", { level: 3, name: "Keyboard" })).toBeTruthy();
  expect(screen.getByText("Other shortcuts")).toBeTruthy();

  fireEvent.change(screen.getByRole("searchbox", { name: "Search settings" }), {
    target: { value: "no-such-setting" },
  });
  expect(screen.getByText("No matching settings")).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search settings" }), { key: "Escape" });
  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" }).value).toBe(
    "",
  );
});

it("keeps the navigation and its indicator mounted across sections and searches", () => {
  setup("general");
  const navigation = screen.getByRole("navigation", { name: "Settings sections" });
  const indicator = navigation.querySelector(".ds-navigation-indicator");
  const search = screen.getByLabelText("Search settings");

  fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
  fireEvent.change(search, { target: { value: "time" } });
  fireEvent.change(search, { target: { value: "" } });

  expect(screen.getByRole("navigation", { name: "Settings sections" })).toBe(navigation);
  expect(navigation.querySelector(".ds-navigation-indicator")).toBe(indicator);
});
