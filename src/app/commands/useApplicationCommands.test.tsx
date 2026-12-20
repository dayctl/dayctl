import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CommandId } from "./command.types";
import { useApplicationCommands } from "./useApplicationCommands";
import { isApplePlatform } from "../../shared/platform";

const menu = vi.hoisted(() => ({ emit: null as null | ((id: CommandId) => void), stop: vi.fn() }));

vi.mock("../../platform/tauri/nativeMenu", () => ({
  listenToNativeMenu: (handler: (id: CommandId) => void) => {
    menu.emit = handler;

    return menu.stop;
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  menu.stop.mockClear();
});

function Probe({ run }: { run: (id: CommandId) => void }) {
  useApplicationCommands(run);

  return null;
}

it("runs a menu accelerator and its WebView key event once", () => {
  const run = vi.fn();
  render(<Probe run={run} />);

  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  menu.emit?.("settings.open");

  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith("settings.open");
});

it("runs different commands independently and skips handled or composing events", () => {
  const run = vi.fn();
  render(<Probe run={run} />);

  menu.emit?.("settings.open");
  menu.emit?.("help.open");
  expect(run).toHaveBeenCalledTimes(2);

  const handled = new KeyboardEvent("keydown", { key: ",", ctrlKey: true, cancelable: true });
  handled.preventDefault();
  window.dispatchEvent(handled);
  fireEvent.keyDown(window, { key: ",", ctrlKey: true, isComposing: true });
  fireEvent.keyDown(window, { key: ",", ctrlKey: true, repeat: true });

  expect(run).toHaveBeenCalledTimes(2);
});

it("dispatches the palette from the platform shortcut and ignores repeats", () => {
  const run = vi.fn();
  render(<Probe run={run} />);
  const apple = isApplePlatform();

  fireEvent.keyDown(window, { key: "K", metaKey: apple, ctrlKey: !apple });
  fireEvent.keyDown(window, { key: "k", metaKey: apple, ctrlKey: !apple, repeat: true });

  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith("palette.open");
});

it("registers one menu subscription and removes it on unmount", () => {
  const listen = vi.spyOn(window, "addEventListener");
  const { unmount } = render(<Probe run={vi.fn()} />);

  expect(listen.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(2);
  unmount();
  expect(menu.stop).toHaveBeenCalledTimes(1);
});
