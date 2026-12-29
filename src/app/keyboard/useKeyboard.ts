import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { CommandRegistry } from "../commands/command.types";
import { KEY_BINDINGS } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { isVimIgnoredTarget, isWorkspaceTarget } from "./keyboardTargets";
import { formatPendingKeys, INITIAL_KEY_STATE, resolveKey } from "./keyboardEngine";
import { getArrowCommand, getRegionItem, runRegionCommand } from "./regions";
import { getBindingToken } from "./keymapSequences";
import type { KeyboardMode } from "./keyboardEngine";

interface UseKeyboardOptions {
  commands: CommandRegistry;
  enabled: boolean;
  mode: KeyboardMode;
  bindings?: readonly CalendarKeyBinding[];
  scoped?: boolean;
  isBlocked?: () => boolean;
  interceptKeyDown?: (event: KeyboardEvent) => boolean;
  onCustomBinding?: (binding: CalendarKeyBinding) => void;
}

export function useKeyboard({
  commands,
  enabled,
  mode,
  bindings = KEY_BINDINGS,
  scoped = false,
  isBlocked,
  interceptKeyDown,
  onCustomBinding,
}: UseKeyboardOptions) {
  const [pending, setPending] = useState({ mode, text: "", keys: [] as readonly string[] });
  const latest = useRef({
    commands,
    enabled,
    mode,
    bindings,
    scoped,
    isBlocked,
    interceptKeyDown,
    onCustomBinding,
  });

  useLayoutEffect(() => {
    latest.current = {
      commands,
      enabled,
      mode,
      bindings,
      scoped,
      isBlocked,
      interceptKeyDown,
      onCustomBinding,
    };
  });

  useEffect(() => {
    let state = INITIAL_KEY_STATE;
    let stateMode = latest.current.mode;

    function reset() {
      state = INITIAL_KEY_STATE;

      setPending((current) => (current.text === "" ? current : { ...current, text: "", keys: [] }));
    }

    function handleKeyDown(event: KeyboardEvent) {
      const current = latest.current;
      const token = getBindingToken(event);

      if (
        event.defaultPrevented ||
        current.isBlocked?.() ||
        event.isComposing ||
        event.keyCode === 229 ||
        current.mode === "insert" ||
        (current.mode === "command" && token !== "Escape") ||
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
        (current.scoped &&
          token !== "Escape" &&
          !/^(?:Mod|Ctrl|Alt|Meta)\+/.test(token) &&
          !isWorkspaceTarget(event.target) &&
          !getRegionItem(event.target)) ||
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

      if (current.mode === "command") {
        event.preventDefault();
        current.commands["event.escape"]?.execute();
        return;
      }

      const item = state === INITIAL_KEY_STATE ? getRegionItem(event.target) : null;
      const arrow = item && getArrowCommand(token, item);

      if (arrow) {
        event.preventDefault();
        runRegionCommand(arrow, 1, item);
        return;
      }

      const result = resolveKey(current.bindings, state, {
        token,
        mode: current.mode,
        repeat: event.repeat,
        now: performance.now(),
      });

      const { outcome } = result;

      state = result.state;

      const pendingKeys = { mode: current.mode, text: formatPendingKeys(state), keys: state.keys };

      setPending((shown) =>
        shown.mode === pendingKeys.mode && shown.text === pendingKeys.text ? shown : pendingKeys,
      );

      if (outcome.type === "ignore") {
        return;
      }

      if (outcome.type === "consume") {
        event.preventDefault();
        return;
      }

      if (outcome.binding.argument !== undefined) {
        event.preventDefault();
        current.onCustomBinding?.(outcome.binding);
        return;
      }

      if (runRegionCommand(outcome.binding.command, outcome.count, event.target)) {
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
    pendingKeys: pending.mode === mode ? pending.keys : [],
  };
}
