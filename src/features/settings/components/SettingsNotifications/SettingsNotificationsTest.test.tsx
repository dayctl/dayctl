import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SettingsNotificationsTest } from "./SettingsNotificationsTest";

const native = vi.hoisted(() => ({ permission: vi.fn(), sendTest: vi.fn() }));

vi.mock("../../../../platform/tauri/reminders", () => ({
  tauriReminders: { ...native, supported: () => true, subscribe: () => () => undefined },
}));

afterEach(cleanup);

it.each([
  ["unsupported", false, /^This build cannot send macOS notifications, so the test is an in-app/],
  ["denied", false, /turned off for dayctl in System Settings/],
  ["authorized", false, /macOS did not accept the notification/],
  ["authorized", true, /^Sent as a macOS notification\.$/],
])("explains a test with permission %s and native delivery %s", async (permission, sent, text) => {
  native.permission.mockResolvedValue(permission);
  native.sendTest.mockResolvedValue(sent);
  render(<SettingsNotificationsTest />);
  await Promise.resolve();
  fireEvent.click(screen.getByRole("button", { name: "Send test" }));

  expect(await screen.findByText(text)).toBeTruthy();
});
