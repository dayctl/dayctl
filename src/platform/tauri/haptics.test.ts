import { beforeEach, expect, it, vi } from "vitest";

import { tauriHaptics } from "./haptics";

const native = vi.hoisted(() => ({
  invoke: vi.fn(() => Promise.resolve()),
  macOS: true,
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: native.invoke }));
vi.mock("./nativePlatform", () => ({ isNativeMacOS: () => native.macOS }));

let now = 0;

beforeEach(() => {
  now += 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  native.macOS = true;
  native.invoke.mockClear();
});

it("limits how often feedback is performed", () => {
  tauriHaptics.perform("alignment");
  now += 49;
  tauriHaptics.perform("alignment");
  expect(native.invoke).toHaveBeenCalledTimes(1);

  now += 1;
  tauriHaptics.perform("levelChange");
  expect(native.invoke).toHaveBeenLastCalledWith("perform_haptic_feedback", {
    pattern: "levelChange",
  });
  expect(native.invoke).toHaveBeenCalledTimes(2);
});

it("stays silent outside the macOS application", () => {
  native.macOS = false;
  tauriHaptics.perform("alignment");

  expect(tauriHaptics.supported()).toBe(false);
  expect(native.invoke).not.toHaveBeenCalled();
});
