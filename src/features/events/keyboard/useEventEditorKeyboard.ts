import { useEffect } from "react";
import type { KeyboardEvent } from "react";

import { getKeyToken } from "../../../app/keyboard/keyboardEngine";

import type { EventEditorKeyboardContext } from "../eventOverlay.types";
import type { EventEditorCommandId } from "./eventEditorBindings";

import { isEditorTextControl, isEditorPicker, moveCaretToEnd } from "./eventEditorFocus";

import { leaveTimeField, moveEditorFocus } from "./eventEditorMovement";
import type { EditorDirection } from "./eventEditorNavigation";

interface UseEventEditorKeyboardOptions {
  keyboard: EventEditorKeyboardContext;
  enabled: boolean;
  disabled: boolean;
  onToggleAllDay: () => void;
  onOpenCommandLine: () => void;
}

const DIRECTIONS = {
  "editor.left": "left",
  "editor.right": "right",
  "editor.up": "up",
  "editor.down": "down",
} as const satisfies Partial<Record<EventEditorCommandId, EditorDirection>>;

function isNavigationCommand(command: EventEditorCommandId): command is keyof typeof DIRECTIONS {
  return Object.prototype.hasOwnProperty.call(DIRECTIONS, command);
}

export function useEventEditorKeyboard({
  keyboard,
  enabled,
  disabled,
  onToggleAllDay,
  onOpenCommandLine,
}: UseEventEditorKeyboardOptions) {
  const { sequence } = keyboard;
  const { reset } = sequence;

  useEffect(() => {
    if (!enabled || disabled || keyboard.mode !== "normal") {
      reset();
    }

    return reset;
  }, [enabled, disabled, keyboard.mode, reset]);

  function execute(command: EventEditorCommandId, target: HTMLElement, form: HTMLFormElement) {
    if (isNavigationCommand(command)) {
      moveEditorFocus(form, DIRECTIONS[command]);
      return;
    }

    if (command === "editor.toggleAllDay") {
      leaveTimeField(form);
      onToggleAllDay();
      return;
    }

    if (command === "editor.commandLine") {
      onOpenCommandLine();
      return;
    }

    if (!isEditorTextControl(target)) {
      return;
    }

    switch (command) {
      case "editor.insert":
      case "editor.activate":
        keyboard.setMode("insert");
        break;

      case "editor.append":
        keyboard.setMode("insert");
        moveCaretToEnd(target);
        break;
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      return;
    }

    if (
      !enabled ||
      disabled ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      keyboard.mode !== "normal"
    ) {
      reset();
      return;
    }

    const form = event.currentTarget;
    const target = event.target;

    if (!(target instanceof HTMLElement) || !form.contains(target)) {
      reset();
      return;
    }

    if (target.closest('[aria-expanded="true"]')) {
      reset();
      return;
    }

    if (event.key === "Tab") {
      reset();
      return;
    }

    if (
      event.key === "Enter" &&
      (isEditorPicker(target) ||
        target.closest('button, [role="button"], [role="switch"], [role="checkbox"]'))
    ) {
      reset();
      return;
    }

    const textControl = isEditorTextControl(target);

    if (textControl && (event.key === "Backspace" || event.key === "Delete")) {
      event.preventDefault();
      reset();
      return;
    }

    const token = getKeyToken(event);

    if (!token) {
      reset();
      return;
    }

    const outcome = sequence.resolve(token, event.repeat);

    if (outcome.type === "ignore") {
      if (textControl && token.length === 1) {
        event.preventDefault();
      }

      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (outcome.type === "run") {
      execute(outcome.binding.command, target, form);
    }
  }

  return { handleKeyDown };
}
