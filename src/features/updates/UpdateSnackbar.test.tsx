import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import type { UpdateState } from "../../app/updates/update.types";
import { UpdateContext } from "../../app/updates/updateContext";
import type { UpdateController } from "../../app/updates/updateContext";
import { UpdateSnackbar } from "./UpdateSnackbar";

const { getAppInfo } = vi.hoisted(() => ({ getAppInfo: vi.fn() }));

vi.mock("../../platform/tauri/appInfo", () => ({ getAppInfo }));

const update = {
  currentVersion: "0.2.8",
  version: "0.3.0",
  kind: "minor",
  notes: "- **Added:** New view.",
} as const;

function show(state: UpdateState, options: Partial<UpdateController> = {}) {
  const value: UpdateController = {
    supported: true,
    state,
    noticeVisible: true,
    check: vi.fn(() => Promise.resolve()),
    download: vi.fn(() => Promise.resolve()),
    retry: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve(false)),
    retryActivation: vi.fn(() => Promise.resolve(false)),
    registerInstallSafety: vi.fn(() => () => undefined),
    requestQuit: vi.fn(() => Promise.resolve()),
    dismiss: vi.fn(),
    ...options,
  };
  render(
    <PreferencesProvider>
      <UpdateContext.Provider value={value}>
        <UpdateSnackbar />
      </UpdateContext.Provider>
    </PreferencesProvider>,
  );
  return value;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  localStorage.clear();
  getAppInfo.mockRejectedValue(new Error("unsupported"));
});

it("offers an available update without blocking the calendar", () => {
  const controller = show({ status: "available", update });

  expect(screen.queryByRole("dialog")).toBeNull();
  click("Update");
  expect(controller.download).toHaveBeenCalledOnce();
  click("Later");
  expect(controller.dismiss).toHaveBeenCalledOnce();
});

it("groups release notes and renders unknown formats as plain text", () => {
  show({ status: "available", update });
  click("What’s new");
  const notes = screen.getByRole("dialog", { name: "What’s new in 0.3.0" });
  expect(within(notes).getByRole("heading", { name: "Added" })).toBeTruthy();
  expect(within(notes).getByText("New view.")).toBeTruthy();
  cleanup();

  show({ status: "available", update: { ...update, notes: "<img src=x onerror=alert(1)>" } });
  click("What’s new");
  expect(document.querySelector("img")).toBeNull();
  expect(screen.getByRole("dialog").textContent).toContain("<img src=x onerror=alert(1)>");
  cleanup();

  show({ status: "available", update: { ...update, notes: "x".repeat(6001) } });
  expect(screen.queryByRole("button", { name: "What’s new" })).toBeNull();
});

it("reports download progress", () => {
  show({
    status: "downloading",
    update,
    progress: { type: "determinate", downloaded: 42, total: 100 },
  });

  expect(screen.getByRole("progressbar", { name: "Update download progress" })).toHaveProperty(
    "value",
    42,
  );
  expect(screen.getByText("42%")).toBeTruthy();
});

it("explains why a restart has to wait", async () => {
  const controller = show({ status: "ready", update });

  click("Restart now");
  expect(controller.install).toHaveBeenCalledOnce();
  expect(await screen.findByText("Finish what you are editing, then restart.")).toBeTruthy();
});

it("retries failures and never reports them as installed", () => {
  const controller = show({
    status: "error",
    operation: "install",
    reason: "signature",
    message: "Failed",
    update,
  });

  expect(screen.getByRole("alert").textContent).toBe("dayctl 0.3.0 could not be installed");
  click("Try again");
  expect(controller.retry).toHaveBeenCalledOnce();
  cleanup();

  const pending = show({ status: "installed", update, activationPending: true });
  expect(screen.getByRole("status").textContent).toBe("Restart to finish updating");
  click("Restart now");
  expect(pending.retryActivation).toHaveBeenCalledOnce();
});

it("shows what is new once after the running version increased", async () => {
  getAppInfo.mockResolvedValue({ name: "dayctl", version: "0.2.7", platform: "macos" });

  show({ status: "idle" }, { noticeVisible: false });
  await waitFor(() => expect(localStorage.getItem("dayctl.last-version")).toBe("0.2.7"));
  expect(screen.queryByRole("complementary")).toBeNull();
  cleanup();

  localStorage.setItem("dayctl.last-version", "0.2.6");
  show({ status: "idle" }, { noticeVisible: false });
  expect(await screen.findByText("dayctl was updated to 0.2.7")).toBeTruthy();
  click("What’s new");
  expect(screen.getByRole("dialog", { name: "What’s new in 0.2.7" })).toBeTruthy();
  cleanup();

  show({ status: "idle" }, { noticeVisible: false });
  await Promise.resolve();
  expect(screen.queryByRole("complementary")).toBeNull();
});
