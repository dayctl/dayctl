import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { CommandRegistry } from "../commands/command.types";
import { KEY_BINDINGS } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { isVimIgnoredTarget } from "./keyboardTargets";
import { formatPendingKeys, getKeyToken, INITIAL_KEY_STATE, resolveKey } from "./keyboardEngine";
import type { KeyboardMode } from "./keyboardEngine";

interface UseKeyboardOptions {
  commands: CommandRegistry;
  enabled: boolean;
  mode: KeyboardMode;
  bindings?: readonly CalendarKeyBinding[];
  isBlocked?: () => boolean;
  interceptKeyDown?: (event: KeyboardEvent) => boolean;
}

export function useKeyboard({
  commands,
  enabled,
  mode,
  bindings = KEY_BINDINGS,
  isBlocked,
  interceptKeyDown,
}: UseKeyboardOptions) {
  const [pending, setPending] = useState({ mode, text: "" });
  const latest = useRef({
    commands,
    enabled,
    mode,
    bindings,
    isBlocked,
    interceptKeyDown,
  });

  useLayoutEffect(() => {
    latest.current = {
      commands,
      enabled,
      mode,
      bindings,
      isBlocked,
      interceptKeyDown,
    };
  });

  useEffect(() => {
    let state = INITIAL_KEY_STATE;
    let stateMode = latest.current.mode;

    function reset() {
      state = INITIAL_KEY_STATE;

      setPending((current) => (current.text === "" ? current : { ...current, text: "" }));
    }

    function handleKeyDown(event: KeyboardEvent) {
      const current = latest.current;
      const token = getKeyToken(event);

      if (
        event.defaultPrevented ||
        current.isBlocked?.() ||
        event.isComposing ||
        event.keyCode === 229 ||
        current.mode === "insert" ||
        current.mode === "command" ||
        isVimIgnoredTarget(event.target, token === "Escape" ? token : "") ||
        (!current.enabled && token !== "Escape")
      ) {
        if (state !== INITIAL_KEY_STATE) {
          reset();
        }

        return;
      }

      if (current.enabled && current.interceptKeyDown?.(event)) {
        reset();
        return;
      }

      if (
        token === null ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isVimIgnoredTarget(event.target, token)
      ) {
        if (state !== INITIAL_KEY_STATE) {
          reset();
        }

        return;
      }

      if (stateMode !== current.mode) {
        state = INITIAL_KEY_STATE;
        stateMode = current.mode;
      }

      const result = resolveKey(current.bindings, state, {
        token,
        mode: current.mode,
        repeat: event.repeat,
        now: performance.now(),
      });

      const { outcome } = result;

      state = result.state;

      setPending({
        mode: current.mode,
        text: formatPendingKeys(state),
      });

      if (outcome.type === "ignore") {
        return;
      }

      if (outcome.type === "consume") {
        event.preventDefault();
        return;
      }

      const command = current.commands[outcome.binding.command];

      if (command && command.enabled !== false) {
        event.preventDefault();
        command.execute(outcome.count);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", reset);
    document.addEventListener("focusin", reset);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", reset);
      document.removeEventListener("focusin", reset);
    };
  }, []);

  return {
    pending: pending.mode === mode ? pending.text : "",
  };
}
