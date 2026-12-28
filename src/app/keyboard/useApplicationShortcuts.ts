import { useEffect, useRef } from "react";

import type { CommandId } from "../commands/command.types";
import { SETTINGS_SEARCH_SHORTCUT } from "./applicationShortcuts";
import { getBindingToken } from "./keymapSequences";
import type { CalendarKeyBinding } from "./keybindings";
import { isApplicationIgnoredTarget, isSettingsSearchIgnoredTarget } from "./keyboardTargets";

function focusSettingsSearch(event: KeyboardEvent): boolean {
  if (
    event.key !== SETTINGS_SEARCH_SHORTCUT.key ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    isSettingsSearchIgnoredTarget(event.target)
  ) {
    return false;
  }

  if (
    document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"], [role="listbox"]')
  ) {
    return false;
  }

  const input = document.querySelector<HTMLInputElement>(
    '[data-settings-search] input[type="search"]',
  );

  if (!input || input.disabled || !input.getClientRects().length) {
    return false;
  }

  event.preventDefault();
  input.focus();

  return true;
}

export function useApplicationShortcuts(
  run: (id: CommandId) => void,
  bindings: readonly CalendarKeyBinding[],
) {
  const latest = useRef({ run, bindings });

  useEffect(() => {
    latest.current = { run, bindings };
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) {
        return;
      }

      if (focusSettingsSearch(event)) {
        return;
      }

      if (isApplicationIgnoredTarget(event.target)) {
        return;
      }

      const token = getBindingToken(event);
      const match = token && latest.current.bindings.find((binding) => binding.keys[0] === token);

      if (match) {
        event.preventDefault();
        latest.current.run(match.command);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
