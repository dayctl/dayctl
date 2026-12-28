import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { patchConfiguration } from "../../../../app/configuration/configurationValues";
import type { ConfigurationUpdate } from "../../../../app/configuration/configurationValues";
import type { ConfigurationData } from "../../../../app/configuration/configurationValues";
import { SettingsConfiguration } from "./SettingsConfiguration";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

let file: ConfigurationData;
let failure: string | null;

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

async function open() {
  render(
    <PreferencesProvider>
      <SettingsConfiguration />
    </PreferencesProvider>,
  );
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  failure = null;
  file = {
    schema_version: 2,
    general: { advanced_settings: true },
    appearance: { density: "compact" },
  };
  invoke.mockReset().mockImplementation((command: string, args: Record<string, unknown> = {}) => {
    if (command === "write_configuration") {
      file = (args.updates as ConfigurationUpdate[]).reduce(patchConfiguration, file);
    }
    if (command === "replace_configuration") file = { schema_version: 2 };

    return Promise.resolve({
      file: "/config/dayctl.toml",
      text: JSON.stringify(file),
      data: file,
      error: failure && { code: "CONFIG_INVALID", message: failure },
      recovered: failure !== null,
    });
  });
});

afterEach(cleanup);

it("resets only after confirmation and stays on the page", async () => {
  await open();

  fireEvent.click(screen.getByRole("button", { name: "Reset…" }));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await settle();
  expect(file).toMatchObject({ appearance: { density: "compact" } });

  fireEvent.click(screen.getByRole("button", { name: "Reset…" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Reset(?!…)/ }));
  await settle();

  expect(file).toEqual({ schema_version: 2, general: { advanced_settings: true } });
  expect(screen.getByText(/Settings reset\./)).toBeTruthy();
});

it("shows an unsupported value and removes only that key", async () => {
  file = { ...file, events: { style: "glass" } };
  await open();

  fireEvent.click(screen.getByRole("button", { name: "Use the default for events.style" }));
  await settle();

  expect(file).toMatchObject({ appearance: { density: "compact" } });
  expect(file.events).not.toMatchObject({ style: "glass" });
  expect(screen.getByRole("status").textContent).toBe("All changes are saved.");
});

it("explains that the last valid settings are used while the file is broken", async () => {
  failure = "expected a value at line 3";
  await open();

  expect(screen.getByRole("alert").textContent).toContain("expected a value at line 3");
  expect(screen.getByRole("alert").textContent).toContain("Using the last valid settings.");
});
