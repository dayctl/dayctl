import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import {
  PREFERENCES_VERSION,
  PREFERENCES_STORAGE_KEY,
} from "../../../../app/preferences/preferences";
import type { LoginItemStatus } from "../../../../platform/tauri/loginItem";
import { SettingsGeneral } from "./SettingsGeneral";

const native = vi.hoisted(() => ({
  supported: true,
  status: vi.fn<() => Promise<LoginItemStatus>>(),
  setLoginItem: vi.fn<(enabled: boolean) => Promise<LoginItemStatus>>(),
  setRestore: vi.fn<(enabled: boolean) => Promise<void>>(),
}));

vi.mock("../../../../platform/tauri/loginItem", () => ({
  tauriLoginItem: {
    supported: () => native.supported,
    status: native.status,
    setEnabled: native.setLoginItem,
  },
}));
vi.mock("../../../../platform/tauri/windowRestore", () => ({
  tauriWindowRestore: { supported: () => native.supported, setEnabled: native.setRestore },
}));

beforeEach(() => {
  native.supported = true;
  native.status.mockReset().mockResolvedValue("disabled");
  native.setLoginItem.mockReset().mockResolvedValue("enabled");
  native.setRestore.mockReset().mockResolvedValue();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const setup = () =>
  render(
    <PreferencesProvider>
      <SettingsGeneral />
    </PreferencesProvider>,
  );
const toggle = (name: string) => screen.getByRole<HTMLButtonElement>("switch", { name });
const checked = (name: string) => toggle(name).getAttribute("aria-checked");
const stored = () => JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as object;
const ready = () => waitFor(() => expect(toggle("Launch at login").disabled).toBe(false));

describe("launch at login", () => {
  it("shows the system state and never registers on its own", async () => {
    native.status.mockResolvedValue("enabled");
    setup();

    expect(toggle("Launch at login").disabled).toBe(true);
    await ready();
    expect(checked("Launch at login")).toBe("true");
    expect(native.setLoginItem).not.toHaveBeenCalled();
    expect(stored()).toEqual({ version: PREFERENCES_VERSION });
  });

  it("updates the switch immediately and blocks concurrent changes", async () => {
    let finish: (status: LoginItemStatus) => void = () => undefined;

    native.setLoginItem.mockImplementation(() => new Promise((resolve) => (finish = resolve)));

    setup();
    await ready();

    fireEvent.click(toggle("Launch at login"));

    expect(checked("Launch at login")).toBe("true");
    expect(toggle("Launch at login").disabled).toBe(true);

    fireEvent.click(toggle("Launch at login"));

    expect(native.setLoginItem.mock.calls).toEqual([[true]]);

    act(() => finish("enabled"));

    await ready();

    expect(checked("Launch at login")).toBe("true");
  });

  it("reconciles optimistic state when system approval is required", async () => {
    native.setLoginItem.mockResolvedValue("requiresApproval");

    setup();
    await ready();

    fireEvent.click(toggle("Launch at login"));

    expect(checked("Launch at login")).toBe("true");

    await screen.findByText(/System Settings > General > Login Items/);

    expect(checked("Launch at login")).toBe("false");
    expect(toggle("Launch at login").disabled).toBe(false);
  });

  it("restores the system value and reports a failure", async () => {
    native.setLoginItem.mockRejectedValue(new Error("denied"));
    setup();
    await ready();

    fireEvent.click(toggle("Launch at login"));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Unable to change launch at login.",
    );
    expect(checked("Launch at login")).toBe("false");
  });

  it("follows changes made outside the app when the window regains focus", async () => {
    setup();
    await ready();
    native.status.mockResolvedValue("requiresApproval");

    fireEvent.focus(window);

    expect(await screen.findByText(/System Settings > General > Login Items/)).toBeTruthy();
    expect(checked("Launch at login")).toBe("false");
  });

  it("stays disabled when the state cannot be read", async () => {
    native.status.mockRejectedValue(new Error("unavailable"));
    setup();

    expect((await screen.findByRole("alert")).textContent).toBe("Unable to check launch at login.");
    expect(toggle("Launch at login").disabled).toBe(true);
  });
});

describe("window restoration", () => {
  it("stores the preference after the native layer accepts it", async () => {
    setup();

    fireEvent.click(toggle("Restore window size and position"));

    await waitFor(() => expect(stored()).toMatchObject({ restoreWindow: true }));
    expect(native.setRestore.mock.calls).toEqual([[true]]);
  });

  it("keeps the preference off when the native layer fails", async () => {
    native.setRestore.mockRejectedValue(new Error("disk"));
    setup();

    fireEvent.click(toggle("Restore window size and position"));

    await screen.findByText("Unable to change window restoration.");
    expect(checked("Restore window size and position")).toBe("false");
    expect(stored()).toEqual({ version: PREFERENCES_VERSION });
  });
});

it("hides desktop controls where they are unsupported", () => {
  native.supported = false;
  setup();

  expect(screen.queryByRole("switch", { name: "Launch at login" })).toBeNull();
  expect(screen.queryByRole("switch", { name: "Restore window size and position" })).toBeNull();
  expect(toggle("Return to the last date")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Date format" })).toBeTruthy();
  expect(native.status).not.toHaveBeenCalled();
});
