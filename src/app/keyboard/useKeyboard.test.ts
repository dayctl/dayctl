import { cleanup, fireEvent, renderHook } from "@testing-library/react";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { CommandRegistry } from "../commands/command.types";
import type { KeyboardMode } from "./keyboardEngine";
import { useKeyboard } from "./useKeyboard";

afterEach(() => {
  cleanup();
});

describe("useKeyboard", () => {
  function setup(enabled = true) {
    const nextDay = vi.fn();
    const startOfMonth = vi.fn();
    const escape = vi.fn();

    const commands: CommandRegistry = {
      "calendar.nextDay": {
        label: "Next day",
        execute: nextDay,
      },
      "calendar.startOfMonth": {
        label: "Start of month",
        execute: startOfMonth,
      },
      "event.escape": {
        label: "Escape inspector",
        execute: escape,
      },
    };

    const hook = renderHook(() => useKeyboard({ commands, enabled, mode: "normal" }));

    return {
      nextDay,
      startOfMonth,
      escape,
      ...hook,
    };
  }

  it("ignores keys while blocked and recovers afterwards", () => {
    const nextDay = vi.fn();
    let blocked = true;

    renderHook(() =>
      useKeyboard({
        commands: { "calendar.nextDay": { label: "Next day", execute: nextDay } },
        enabled: true,
        mode: "normal",
        isBlocked: () => blocked,
      }),
    );

    fireEvent.keyDown(window, { key: "l" });
    expect(nextDay).not.toHaveBeenCalled();

    blocked = false;
    fireEvent.keyDown(window, { key: "l" });
    expect(nextDay).toHaveBeenCalledTimes(1);
  });

  it("executes a single-key command", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).toHaveBeenCalledTimes(1);
  });

  it("executes a multi-key sequence", () => {
    const { startOfMonth } = setup();

    fireEvent.keyDown(window, { key: "g" });

    expect(startOfMonth).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "g" });

    expect(startOfMonth).toHaveBeenCalledTimes(1);
  });

  it("ignores modified keys", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, {
      key: "l",
      metaKey: true,
    });

    expect(nextDay).not.toHaveBeenCalled();
  });

  it("ignores commands when disabled", () => {
    const { nextDay } = setup(false);

    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).not.toHaveBeenCalled();
  });

  it("keeps Escape available when Vim shortcuts are disabled", () => {
    const { escape } = setup(false);

    fireEvent.keyDown(window, { key: "Escape" });

    expect(escape).toHaveBeenCalledTimes(1);
  });

  it("ignores composing key presses", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, { key: "l", isComposing: true });
    fireEvent.keyDown(window, { key: "l", keyCode: 229 });

    expect(nextDay).not.toHaveBeenCalled();
  });

  it("repeats motions but not other commands", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, { key: "l", repeat: true });
    fireEvent.keyDown(window, { key: "l", repeat: true });

    expect(nextDay).toHaveBeenCalledTimes(2);
  });

  it("passes a count to the command in one invocation", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, { key: "3" });
    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).toHaveBeenCalledTimes(1);
    expect(nextDay).toHaveBeenCalledWith(3);
  });

  it("clears a count on window blur", () => {
    const { nextDay } = setup();

    fireEvent.keyDown(window, { key: "3" });
    fireEvent.blur(window);
    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).toHaveBeenCalledWith(undefined);
  });

  it("does not run commands in insert and command mode", () => {
    const nextDay = vi.fn();
    const commands: CommandRegistry = { "calendar.nextDay": { label: "Next", execute: nextDay } };
    const { rerender } = renderHook(({ mode }) => useKeyboard({ commands, enabled: true, mode }), {
      initialProps: { mode: "insert" as KeyboardMode },
    });

    fireEvent.keyDown(window, { key: "l" });
    rerender({ mode: "command" });
    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).not.toHaveBeenCalled();
  });

  it("does not consume or run keys another handler already handled", () => {
    const { nextDay } = setup();
    const event = new KeyboardEvent("keydown", { key: "l", cancelable: true });

    event.preventDefault();
    window.dispatchEvent(event);

    expect(nextDay).not.toHaveBeenCalled();
  });

  it("registers one listener for the lifetime of the hook", () => {
    const add = vi.spyOn(window, "addEventListener");
    const { rerender, unmount } = renderHook(
      ({ enabled }) => useKeyboard({ commands: {}, enabled, mode: "normal" }),
      { initialProps: { enabled: true } },
    );
    const registered = add.mock.calls.filter(([type]) => type === "keydown").length;

    rerender({ enabled: false });
    rerender({ enabled: true });
    unmount();

    expect(registered).toBe(1);
    expect(add.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1);
    add.mockRestore();
  });

  it("ignores typing inside inputs", () => {
    const { nextDay } = setup();

    const input = document.createElement("input");

    document.body.appendChild(input);

    try {
      fireEvent.keyDown(input, { key: "l" });

      expect(nextDay).not.toHaveBeenCalled();
    } finally {
      input.remove();
    }
  });

  it("leaves Enter to focused buttons", () => {
    const open = vi.fn();
    const commands: CommandRegistry = { "event.open": { label: "Open", execute: open } };

    renderHook(() => useKeyboard({ commands, enabled: true, mode: "normal" }));
    const button = document.createElement("button");

    document.body.appendChild(button);

    try {
      fireEvent.keyDown(button, { key: "Enter" });
      expect(open).not.toHaveBeenCalled();
      fireEvent.keyDown(document.body, { key: "Enter" });
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      button.remove();
    }
  });

  it("cancels a sequence with Escape", () => {
    const { startOfMonth } = setup();

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "g" });

    expect(startOfMonth).not.toHaveBeenCalled();
  });

  it("removes listeners on unmount", () => {
    const { nextDay, unmount } = setup();

    unmount();

    fireEvent.keyDown(window, { key: "l" });

    expect(nextDay).not.toHaveBeenCalled();
  });
});
