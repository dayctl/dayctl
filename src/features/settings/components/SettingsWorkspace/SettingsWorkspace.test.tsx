import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { SettingsWorkspace } from "./SettingsWorkspace";

afterEach(cleanup);

it("resets every switch on the page together with the layout", () => {
  render(
    <PreferencesProvider>
      <SettingsWorkspace />
    </PreferencesProvider>,
  );
  const states = () =>
    screen.getAllByRole("switch").map((control) => control.getAttribute("aria-checked"));
  const initial = states();

  for (const control of screen.getAllByRole("switch")) fireEvent.click(control);
  expect(states()).not.toEqual(initial);

  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(states()).toEqual(initial);
});
