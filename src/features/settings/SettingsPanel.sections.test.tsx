import { cleanup, fireEvent, screen } from "@testing-library/react";

import { afterEach, expect, it } from "vitest";

import { synchronize, list, check, setup, sectionNames } from "./SettingsPanel.testSupport";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("reveals advanced sections and options with one switch", () => {
  setup("general");
  expect(sectionNames()).toEqual([
    "General",
    "Accounts",
    "Calendar",
    "Appearance",
    "Keyboard",
    "About",
  ]);

  fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
  expect(screen.queryByRole("region", { name: "Themes" })).toBeNull();
  expect(screen.queryByLabelText("Custom accent color")).toBeNull();

  fireEvent.click(screen.getByRole("switch", { name: "Advanced settings" }));
  expect(screen.getByRole("region", { name: "Themes" })).toBeTruthy();
  expect(screen.getByLabelText("Custom accent color")).toBeTruthy();
  expect(sectionNames()).toContain("Workspace");

  fireEvent.click(screen.getByRole("button", { name: "Workspace" }));
  fireEvent.click(screen.getByRole("switch", { name: "Advanced settings" }));
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
});

it("manages accounts and returns from conflict review to Accounts", async () => {
  setup("accounts");

  fireEvent.click(await screen.findByRole("button", { name: "Sync now" }));
  expect(synchronize).toHaveBeenCalledWith("account-one");

  fireEvent.click(screen.getByRole("button", { name: "Review conflicts (2)" }));
  expect(await screen.findByRole("region", { name: "Synchronization issues" })).toBeTruthy();
  expect(list).toHaveBeenCalledWith("account-one");

  fireEvent.click(screen.getByRole("button", { name: "General" }));
  expect(screen.queryByRole("region", { name: "Synchronization issues" })).toBeNull();
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
});

it("offers update controls where updates are supported", () => {
  setup("general");

  fireEvent.click(screen.getByRole("button", { name: "About" }));
  fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

  expect(check).toHaveBeenCalled();
  expect(screen.getByRole("switch", { name: "Automatic patch updates" })).toBeTruthy();
});
