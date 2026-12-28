import { fireEvent, render, screen } from "@testing-library/react";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../../../app/preferences/preferences";

import { SettingsKeymap } from "./SettingsKeymap";

export function setup(profile: "standard" | "vim" = "standard") {
  render(
    <PreferencesProvider>
      <SettingsKeymap profile={profile} />
    </PreferencesProvider>,
  );
}

export function choose(trigger: string, item: string | RegExp) {
  const button = screen.getByRole("button", { name: trigger });

  fireEvent.pointerDown(button, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

export const stored = () =>
  (
    JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as {
      keymap?: Record<string, Record<string, string[]>>;
    }
  ).keymap;

export const recorder = (action: string) =>
  screen.getByRole("textbox", { name: `Press the new shortcut for ${action}` });
