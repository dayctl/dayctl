import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import {
  PREFERENCES_STORAGE_KEY,
  DEFAULT_PREFERENCES,
} from "../../../../app/preferences/preferences";
import { THEMES } from "../../../../design-system/themes/themes";
import { SettingsAppearance } from "./SettingsAppearance";

const root = document.documentElement;
const stored = () =>
  JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as Record<string, unknown>;

function renderAppearance() {
  render(
    <PreferencesProvider>
      <SettingsAppearance />
    </PreferencesProvider>,
  );
}

beforeEach(() => {
  root.removeAttribute("data-theme");
  root.removeAttribute("data-theme-family");
});

afterEach(cleanup);

const themeRadios = () =>
  within(screen.getByRole("radiogroup", { name: "Theme" })).getAllByRole("radio");

it("lists every theme as a radio with the default selected", () => {
  renderAppearance();

  const radios = themeRadios();
  expect(radios).toHaveLength(THEMES.length);
  expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: /^Default/ })).toHaveProperty("checked", true);
  expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
  expect(root.dataset.themeFamily).toBe("default");
});

it("applies and persists every theme immediately without touching other preferences", () => {
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: 1, ...DEFAULT_PREFERENCES, appearance: "dark", font: "inter" }),
  );
  renderAppearance();

  for (const theme of THEMES) {
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${theme.label}`) }));

    expect(root.dataset.themeFamily).toBe(theme.id);
    expect(root.dataset.theme).toBe("dark");
    expect(stored()).toMatchObject({ theme: theme.id, appearance: "dark", font: "inter" });
    expect(themeRadios().filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
  }
});

it("restores a stored theme and falls back from an invalid one", () => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, theme: "gruvbox" }));
  renderAppearance();
  expect(root.dataset.themeFamily).toBe("gruvbox");
  expect(screen.getByRole("radio", { name: /^Gruvbox/ })).toHaveProperty("checked", true);

  cleanup();
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, theme: "missing" }));
  renderAppearance();
  expect(root.dataset.themeFamily).toBe("default");
});

it("renders previews as decorative markup scoped to their theme", () => {
  renderAppearance();

  const previews = document.querySelectorAll<HTMLElement>("[data-theme-family][aria-hidden]");
  expect(previews).toHaveLength(THEMES.length);
  expect([...previews].map((preview) => preview.dataset.themeFamily)).toEqual(
    THEMES.map((theme) => theme.id),
  );
  expect(document.querySelector("[role='grid'], [role='button'][aria-hidden]")).toBeNull();
});
