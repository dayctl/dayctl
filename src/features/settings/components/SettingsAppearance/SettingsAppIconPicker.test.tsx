import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { SettingsAppIconPicker } from "./SettingsAppIconPicker";

afterEach(cleanup);

it("starts with yellow and saves another choice", () => {
  render(
    <PreferencesProvider>
      <SettingsAppIconPicker />
    </PreferencesProvider>,
  );
  const option = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });

  expect(option("Yellow").checked).toBe(true);
  fireEvent.click(option("Black"));
  expect(option("Black").checked).toBe(true);
  expect(option("Yellow").checked).toBe(false);
});
