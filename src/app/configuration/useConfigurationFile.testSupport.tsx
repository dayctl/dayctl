import { act, render, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import { PreferencesProvider, usePreferences } from "../preferences/PreferencesProvider";
import type { PreferencesController } from "../preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../preferences/preferences";
import { patchConfiguration } from "./configurationValues";
import type { ConfigurationUpdate } from "./configurationValues";
import type { ConfigurationData } from "./configurationValues";
import { ConfigurationNotice } from "./ConfigurationNotice";
import { SettingsConfiguration } from "../../features/settings/components/SettingsConfiguration/SettingsConfiguration";

export const INVALID = Object.assign(new Error("expected a value"), { code: "CONFIG_INVALID" });

export const state = {
  file: null as ConfigurationData | null,
  broken: false,
  writes: [] as ConfigurationUpdate[][],
  releaseWrite: null as (() => void) | null,
  holdWrites: false,
  controller: null as unknown as PreferencesController,
};

export function snapshot() {
  return {
    file: "/home/person/.config/dayctl/dayctl.toml",
    text: state.file && JSON.stringify(state.file),
    data: state.file,
    error: state.broken ? { code: INVALID.code, message: INVALID.message } : null,
    recovered: state.broken && state.file !== null,
  };
}

export async function native(command: string, args: Record<string, unknown> = {}) {
  if (command === "read_configuration") return snapshot();

  if (command === "write_configuration") {
    const updates = args.updates as ConfigurationUpdate[];

    state.writes.push(updates);
    if (state.holdWrites) await new Promise<void>((resolve) => (state.releaseWrite = resolve));
    if (state.broken) return Promise.reject(INVALID);

    state.file = updates.reduce(patchConfiguration, state.file ?? { schema_version: 2 });
    return snapshot();
  }

  if (command === "replace_configuration") {
    state.broken = false;
    state.file = args.text
      ? (JSON.parse(args.text as string) as ConfigurationData)
      : { schema_version: 2 };
    return snapshot();
  }

  throw new Error(`unexpected ${command}`);
}

export function Probe() {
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
  state.controller = current;

  return null;
}

export async function start() {
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await waitFor(() => expect(state.controller.configuration.file).not.toBeNull());
  await settle();
}

export const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
export const poll = () => act(() => vi.advanceTimersByTimeAsync(2000));
export const store = (value: object) =>
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, ...value }));
