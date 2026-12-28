import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider, usePreferences } from "../preferences/PreferencesProvider";
import type { PreferencesController } from "../preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../preferences/preferences";
import { patchConfiguration } from "./configurationValues";
import type { ConfigurationUpdate } from "./configurationValues";
import type { ConfigurationData } from "./configurationValues";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

const channels = new Set<Channel>();

class Channel {
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(readonly name: string) {
    channels.add(this);
  }

  postMessage(data: unknown) {
    for (const channel of channels) {
      if (channel !== this && channel.name === this.name) {
        channel.onmessage?.({ data: structuredClone(data) });
      }
    }
  }

  close() {
    channels.delete(this);
  }
}

let file: ConfigurationData | null;
let broken: boolean;
let readDelay: number;
const windows: Record<string, PreferencesController> = {};

const open = (name: string, ownsLastView = true) => {
  const { result, unmount } = renderHook(usePreferences, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <PreferencesProvider ownsLastView={ownsLastView}>{children}</PreferencesProvider>
    ),
  });

  Object.defineProperty(windows, name, { configurable: true, get: () => result.current });

  return { unmount };
};
const wait = (duration = 0) => act(() => vi.advanceTimersByTimeAsync(duration));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("BroadcastChannel", Channel);
  localStorage.clear();
  file = null;
  broken = false;
  readDelay = 0;
  invoke.mockImplementation((command: string, { updates, text }: Record<string, unknown> = {}) => {
    if (command === "write_configuration") {
      if (broken) return Promise.reject(new Error("invalid"));
      file = (updates as ConfigurationUpdate[]).reduce(patchConfiguration, file ?? {});
    }
    if (command === "replace_configuration") {
      file = text ? (JSON.parse(text as string) as ConfigurationData) : { schema_version: 2 };
    }

    const snapshot = {
      file: "/config/dayctl.toml",
      text: file && JSON.stringify(file),
      data: file,
      error: broken ? { code: "CONFIG_INVALID", message: "invalid" } : null,
      recovered: broken,
    };

    return command === "read_configuration" && readDelay > 0
      ? new Promise((resolve) => setTimeout(() => resolve(snapshot), readDelay))
      : Promise.resolve(snapshot);
  });
  open("calendar");
  await wait();
});

afterEach(() => {
  cleanup();
  channels.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("applies a change in the other window before the file is polled", async () => {
  open("settings", false);
  await wait();
  act(() => windows.settings.update({ density: "compact" }));
  expect(windows.calendar.preferences.density).toBe("compact");

  act(() => windows.calendar.update({ eventStyle: "solid" }));
  await wait();

  expect(windows.settings.preferences).toMatchObject({ density: "compact", eventStyle: "solid" });
  expect(file).toMatchObject({ appearance: { density: "compact" }, events: { style: "solid" } });
  expect(windows.calendar.configuration.unsaved).toBe(false);
});

it("keeps a saved change visible while the other window reads the file again", async () => {
  open("settings", false);
  await wait();
  readDelay = 100;
  act(() => windows.settings.update({ eventStyle: "solid" }));
  await wait();
  act(() => windows.settings.update({ density: "compact" }));

  expect(windows.calendar.preferences).toMatchObject({ density: "compact", eventStyle: "solid" });
  await wait(500);
  expect(windows.calendar.preferences).toMatchObject({ density: "compact", eventStyle: "solid" });
  expect(windows.calendar.configuration.unsaved).toBe(false);
});

it("saves a change after the window that made it was closed", async () => {
  const settings = open("settings", false);
  await wait();
  broken = true;
  await wait(2000);
  act(() => windows.settings.update({ density: "compact" }));
  await wait();
  settings.unmount();
  broken = false;
  await wait(8000);

  expect(file).toMatchObject({ appearance: { density: "compact" } });
  expect(windows.calendar.preferences.density).toBe("compact");
});

it("hands unsaved changes to a window that opens later", async () => {
  broken = true;
  await wait(2000);
  act(() => windows.calendar.update({ density: "compact" }));
  await wait();
  open("settings", false);
  await wait();

  expect(windows.settings.preferences.density).toBe("compact");
  expect(windows.settings.configuration.unsaved).toBe(true);
});

it("resets both windows together", async () => {
  open("settings", false);
  await wait();
  act(() => windows.calendar.update({ density: "compact" }));
  await wait();
  await act(() => windows.settings.configuration.reset());
  await wait();

  expect(windows.calendar.preferences.density).toBe("comfortable");
  expect(file).toEqual({ schema_version: 2 });
});

it("leaves the last used view to the calendar window", async () => {
  open("settings", false);
  await wait();
  act(() => windows.calendar.update({ lastView: "day" }));
  act(() => windows.settings.update({ density: "compact" }));
  await wait();

  expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!)).toMatchObject({
    lastView: "day",
    density: "compact",
  });
});
