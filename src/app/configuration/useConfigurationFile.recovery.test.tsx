import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  INVALID,
  state,
  native,
  start,
  settle,
  poll,
  store,
} from "./useConfigurationFile.testSupport";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  state.file = null;
  state.broken = false;
  state.holdWrites = false;
  state.releaseWrite = null;
  state.writes = [];
  invoke.mockReset();
  invoke.mockImplementation(native);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("holds changes while the file is invalid and saves them once it is fixed", async () => {
  state.file = { appearance: { mode: "dark" } };
  await start();
  state.broken = true;
  await poll();
  expect(screen.queryByText("Settings changes are not saved")).toBeNull();
  act(() => state.controller.update({ density: "compact" }));
  await settle();

  expect(state.writes).toEqual([]);
  expect(screen.getByText("Settings changes are not saved")).toBeTruthy();
  expect(screen.getByText(/lost if you quit before the file is fixed/)).toBeTruthy();
  expect(state.controller.preferences).toMatchObject({ appearance: "dark", density: "compact" });
  expect(screen.getByText(INVALID.message)).toBeTruthy();

  state.broken = false;
  await poll();

  expect(state.file).toEqual({ appearance: { mode: "dark", density: "compact" } });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("migrates stored preferences after an invalid file with a backup is fixed", async () => {
  store({ timeFormat: "12h" });
  state.file = { appearance: { mode: "dark" } };
  state.broken = true;
  await start();
  expect(state.writes).toEqual([]);

  state.broken = false;
  await poll();

  expect(state.file).toEqual({ appearance: { mode: "dark" }, general: { time_format: "12h" } });
});

it("retries a failed write and clears the error", async () => {
  await start();
  invoke.mockImplementation((command: string, args: Record<string, unknown>) =>
    command === "write_configuration" ? Promise.reject(INVALID) : native(command, args),
  );
  act(() => state.controller.update({ density: "compact" }));
  await settle();
  expect(state.controller.configuration.error?.message).toBe(INVALID.message);

  invoke.mockImplementation(native);
  await poll();

  expect(state.file).toMatchObject({ appearance: { density: "compact" } });
  expect(state.controller.configuration.error).toBeNull();
});

it("clears the error once a failed read succeeds again", async () => {
  await start();
  invoke.mockRejectedValueOnce(INVALID);
  await poll();
  expect(state.controller.configuration.error?.message).toBe(INVALID.message);

  await poll();

  expect(state.controller.configuration.error).toBeNull();
});

it("lists an unsupported value and resets only that key", async () => {
  state.file = { appearance: { radius: 7, density: "compact" } };
  await start();

  expect(screen.getByText(/appearance\.radius is 7/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use the default for appearance.radius" }));
  await settle();

  expect(state.file).toEqual({ appearance: { density: "compact" } });
  expect(screen.queryByText(/appearance\.radius/)).toBeNull();
});

it("resets every setting but keeps the last used view", async () => {
  store({ lastView: "day" });
  state.file = { appearance: { mode: "dark" }, keyboard: { vim: false } };
  await start();
  await act(() => state.controller.configuration.reset());

  expect(state.file).toEqual({ schema_version: 2 });
  expect(state.controller.preferences).toMatchObject({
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
