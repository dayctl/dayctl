import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import {
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_VERSION,
} from "../../../../app/preferences/preferences";
import { THEMES } from "../../../../design-system/themes/themes";
import { SettingsAppearance } from "./SettingsAppearance";

const root = document.documentElement;
const stored = () =>
  JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as Record<string, unknown>;

const store = (preferences: object) =>
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: PREFERENCES_VERSION, advancedSettings: true, ...preferences }),
  );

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
  store({});
});

afterEach(cleanup);

const themeRadios = (name = "Light theme") =>
  within(screen.getByRole("radiogroup", { name })).getAllByRole("radio");

it("lists every theme as a radio with the default selected", () => {
  renderAppearance();

  for (const group of ["Light theme", "Dark theme"]) {
    const radios = themeRadios(group);

    expect(radios).toHaveLength(THEMES.length);
    expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
    expect(
      within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", {
        name: /^Default/,
      }),
    ).toHaveProperty("checked", true);
  }

  expect(root.dataset.themeFamily).toBe("default");
});

it("applies and persists every theme immediately without touching other preferences", () => {
  store({ appearance: "dark", darkTheme: "default", font: "inter" });
  renderAppearance();

  for (const theme of THEMES) {
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Dark theme" })).getByRole("radio", {
        name: new RegExp(`^${theme.label}`),
      }),
    );

    expect(root.dataset.themeFamily).toBe(theme.id);
    expect(root.dataset.theme).toBe("dark");
    expect(stored()).toMatchObject({ darkTheme: theme.id, appearance: "dark", font: "inter" });
    expect(
      themeRadios("Dark theme").filter((radio) => (radio as HTMLInputElement).checked),
    ).toHaveLength(1);
  }
});

it("restores a stored theme and falls back from an invalid one", () => {
  store({ theme: "gruvbox" });
  renderAppearance();
  expect(root.dataset.themeFamily).toBe("gruvbox");
  expect(
    within(screen.getByRole("radiogroup", { name: "Light theme" })).getByRole("radio", {
      name: /^Gruvbox/,
    }),
  ).toHaveProperty("checked", true);

  cleanup();
  store({ theme: "missing" });
  renderAppearance();
  expect(root.dataset.themeFamily).toBe("default");
});

it("renders previews as decorative markup scoped to their theme", () => {
  renderAppearance();

  const previews = document.querySelectorAll<HTMLElement>(
    ".settings-themes [data-theme-family][aria-hidden]",
  );
  expect(previews).toHaveLength(THEMES.length * 2);
  expect([...previews].map((preview) => preview.dataset.themeFamily)).toEqual([
    ...THEMES.map((theme) => theme.id),
    ...THEMES.map((theme) => theme.id),
  ]);
  expect(document.querySelector("[role='grid'], [role='button'][aria-hidden]")).toBeNull();
});

const accents = () => screen.getByRole("radiogroup", { name: "Accent color" });
const accent = (name: string) => within(accents()).getByRole<HTMLInputElement>("radio", { name });
const chooseTheme = (name: RegExp) =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: "Light theme" })).getByRole("radio", { name }),
  );

it("uses the accent of a custom theme until an accent is chosen", () => {
  store({ appearance: "light" });
  renderAppearance();
  expect(accent("System").checked).toBe(true);
  expect(root.dataset.accent).toBe("custom");

  chooseTheme(/^Gruvbox/);
  expect(accent("Theme").checked).toBe(true);
  expect(root.dataset.accent).toBeUndefined();

  fireEvent.click(accent("System"));
  expect(stored().accent).toBe("system");
  expect(root.dataset.accent).toBe("custom");

  chooseTheme(/^Nord/);
  expect(accent("System").checked).toBe(true);

  fireEvent.click(accent("Theme"));
  expect(stored().accent).toBe("automatic");
  chooseTheme(/^Default/);
  expect(accent("System").checked).toBe(true);
});

it("previews each event style independently of the selected one", () => {
  renderAppearance();
  const styles = document.querySelectorAll<HTMLElement>(".settings-event-styles .ds-event");

  expect([...styles].map((style) => style.dataset.eventStyle)).toEqual([
    "soft",
    "solid",
    "outline",
    "minimal",
    "classic",
  ]);
});
