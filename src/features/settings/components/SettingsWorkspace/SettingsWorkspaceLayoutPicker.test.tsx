import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import {
  PreferencesProvider,
  usePreferences,
} from "../../../../app/preferences/PreferencesProvider";
import { SettingsWorkspaceLayoutPicker } from "./SettingsWorkspaceLayoutPicker";

function PreferenceButtons() {
  const { update } = usePreferences();

  return (
    <>
      <button onClick={() => update({ advancedSettings: true })}>Show advanced</button>
      <button onClick={() => update({ density: "compact" })}>Change density</button>
    </>
  );
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("applies a layout from its preview and selects none for a custom arrangement", () => {
  render(
    <PreferencesProvider>
      <SettingsWorkspaceLayoutPicker />
      <PreferenceButtons />
    </PreferencesProvider>,
  );

  fireEvent.click(screen.getByText("Show advanced"));
  fireEvent.click(screen.getByRole("radio", { name: "Focus" }));
  expect(screen.getByRole("radio", { name: "Focus" })).toHaveProperty("checked", true);

  fireEvent.click(screen.getByText("Change density"));
  expect(screen.getAllByRole("radio").every((radio) => !(radio as HTMLInputElement).checked)).toBe(
    true,
  );
  expect(screen.getByText(/^Custom\./)).toBeTruthy();
});
