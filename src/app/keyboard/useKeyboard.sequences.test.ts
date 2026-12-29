// @vitest-environment jsdom
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommandRegistry } from "../commands/command.types";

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

  it("cancels a sequence with Escape", () => {
    const { startOfMonth } = setup();

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "g" });

    expect(startOfMonth).not.toHaveBeenCalled();
  });
});
