import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider, usePreferences } from "../preferences/PreferencesProvider";
import type { PreferencesController } from "../preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../preferences/preferences";
import { patchConfiguration } from "./configurationDocument";
import type { ConfigurationData, ConfigurationUpdate } from "./configurationDocument";
import { ConfigurationNotice } from "./ConfigurationNotice";
import { SettingsConfiguration } from "../../features/settings/components/SettingsConfiguration/SettingsConfiguration";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

const INVALID = Object.assign(new Error("expected a value"), { code: "CONFIG_INVALID" });

let file: ConfigurationData | null;
let broken: boolean;
let writes: ConfigurationUpdate[][];
let releaseWrite: (() => void) | null;
let holdWrites: boolean;
let controller: PreferencesController;

function snapshot() {
  return {
    file: "/home/person/.config/dayctl/dayctl.toml",
    text: file && JSON.stringify(file),
    data: file,
    error: broken ? { code: INVALID.code, message: INVALID.message } : null,
    recovered: broken && file !== null,
  };
}

async function native(command: string, args: Record<string, unknown> = {}) {
  if (command === "read_configuration") return snapshot();

  if (command === "write_configuration") {
    const updates = args.updates as ConfigurationUpdate[];

    writes.push(updates);
    if (holdWrites) await new Promise<void>((resolve) => (releaseWrite = resolve));
    if (broken) return Promise.reject(INVALID);

    file = updates.reduce(patchConfiguration, file ?? { schema_version: 2 });
    return snapshot();
  }

  if (command === "replace_configuration") {
    broken = false;
    file = args.text
      ? (JSON.parse(args.text as string) as ConfigurationData)
      : { schema_version: 2 };
    return snapshot();
  }

  throw new Error(`unexpected ${command}`);
}

function Probe() {
  const current = usePreferences();

  return (
    <>
      <SettingsConfiguration />
      <ConfigurationNotice />
      <Capture controller={current} />
    </>
  );
}

function Capture({ controller: current }: { controller: PreferencesController }) {
  controller = current;

  return null;
}

async function start() {
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await waitFor(() => expect(controller.configuration.file).not.toBeNull());
  await settle();
}

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const poll = () => act(() => vi.advanceTimersByTimeAsync(2000));
const store = (value: object) =>
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, ...value }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  file = null;
  broken = false;
  holdWrites = false;
  releaseWrite = null;
  writes = [];
  invoke.mockReset();
  invoke.mockImplementation(native);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("does not create a file while every setting is at its default", async () => {
  await start();

  expect(writes).toEqual([]);
});

it("migrates stored preferences once and lets the file win", async () => {
  store({ density: "spacious", eventStyle: "minimal", timeFormat: "12h" });
  file = { appearance: { density: "compact" } };
  await start();

  expect(file).toEqual({
    appearance: { density: "compact" },
    events: { style: "minimal" },
    general: { time_format: "12h" },
  });
  expect(controller.preferences).toMatchObject({ density: "compact", eventStyle: "minimal" });

  file = null;
  await poll();
  cleanup();
  await start();

  expect(file).toBeNull();
  expect(controller.preferences.eventStyle).toBe("soft");
});

it("saves every change made in quick succession", async () => {
  await start();
  act(() => {
    controller.update({ density: "compact" });
    controller.update({ accent: "#112233" });
  });
  await settle();

  expect(file).toMatchObject({ appearance: { density: "compact", accent: "#112233" } });
});

it("keeps a change made while an earlier write is running", async () => {
  await start();
  holdWrites = true;
  act(() => controller.update({ density: "compact" }));
  await settle();
  act(() => controller.update({ density: "spacious" }));
  holdWrites = false;
  releaseWrite?.();
  await settle();

  expect(controller.preferences.density).toBe("spacious");
  expect(file).toMatchObject({ appearance: { density: "spacious" } });
});

it("picks up an external edit that a write returns", async () => {
  await start();
  file = { events: { style: "solid" } };
  act(() => controller.update({ density: "compact" }));
  await settle();

  expect(controller.preferences).toMatchObject({ density: "compact", eventStyle: "solid" });
});

it("applies the default when a line is removed from the file", async () => {
  file = { appearance: { density: "compact" } };
  await start();
  expect(controller.preferences.density).toBe("compact");

  file = {};
  await poll();

  expect(controller.preferences.density).toBe("comfortable");
});

it("holds changes while the file is invalid and saves them once it is fixed", async () => {
  file = { appearance: { mode: "dark" } };
  await start();
  broken = true;
  await poll();
  expect(screen.queryByText("Settings changes are not saved")).toBeNull();
  act(() => controller.update({ density: "compact" }));
  await settle();

  expect(writes).toEqual([]);
  expect(screen.getByText("Settings changes are not saved")).toBeTruthy();
  expect(screen.getByText(/lost if you quit before the file is fixed/)).toBeTruthy();
  expect(controller.preferences).toMatchObject({ appearance: "dark", density: "compact" });
  expect(screen.getByText(INVALID.message)).toBeTruthy();

  broken = false;
  await poll();

  expect(file).toEqual({ appearance: { mode: "dark", density: "compact" } });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("migrates stored preferences after an invalid file with a backup is fixed", async () => {
  store({ timeFormat: "12h" });
  file = { appearance: { mode: "dark" } };
  broken = true;
  await start();
  expect(writes).toEqual([]);

  broken = false;
  await poll();

  expect(file).toEqual({ appearance: { mode: "dark" }, general: { time_format: "12h" } });
});

it("retries a failed write and clears the error", async () => {
  await start();
  invoke.mockImplementation((command: string, args: Record<string, unknown>) =>
    command === "write_configuration" ? Promise.reject(INVALID) : native(command, args),
  );
  act(() => controller.update({ density: "compact" }));
  await settle();
  expect(controller.configuration.error?.message).toBe(INVALID.message);

  invoke.mockImplementation(native);
  await poll();

  expect(file).toMatchObject({ appearance: { density: "compact" } });
  expect(controller.configuration.error).toBeNull();
});

it("clears the error once a failed read succeeds again", async () => {
  await start();
  invoke.mockRejectedValueOnce(INVALID);
  await poll();
  expect(controller.configuration.error?.message).toBe(INVALID.message);

  await poll();

  expect(controller.configuration.error).toBeNull();
});

it("lists an unsupported value and resets only that key", async () => {
  file = { appearance: { radius: 7, density: "compact" } };
  await start();

  expect(screen.getByText(/appearance\.radius is 7/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use the default for appearance.radius" }));
  await settle();

  expect(file).toEqual({ appearance: { density: "compact" } });
  expect(screen.queryByText(/appearance\.radius/)).toBeNull();
});

it("resets every setting but keeps the last used view", async () => {
  store({ lastView: "day" });
  file = { appearance: { mode: "dark" }, keyboard: { vim: false } };
  await start();
  await act(() => controller.configuration.reset());

  expect(file).toEqual({ schema_version: 2 });
  expect(controller.preferences).toMatchObject({
    appearance: "system",
    vimEnabled: false,
    lastView: "day",
  });
});

it("shows why an import was refused", async () => {
  await start();
  invoke.mockImplementation((command: string) =>
    command === "replace_configuration" ? Promise.reject(INVALID) : native(command),
  );
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;

  fireEvent.change(input, { target: { files: [new File(["a ="], "dayctl.toml")] } });
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));

  await waitFor(() => expect(screen.getByText(INVALID.message)).toBeTruthy());
});
