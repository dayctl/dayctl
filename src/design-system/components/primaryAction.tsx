import { createContext, useContext } from "react";
import type { KeyboardEvent } from "react";

import { isApplePlatform } from "../../shared/platform";

export const PrimaryActionHintContext = createContext(true);

export function usePrimaryActionHint(): string | null {
  return useContext(PrimaryActionHintContext) ? (isApplePlatform() ? "⌘ ↵" : "Ctrl ↵") : null;
}

interface ChordEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  keyCode?: number;
  isComposing?: boolean;
}

export function isPrimaryActionChord(event: ChordEvent): boolean {
  return (
    event.key === "Enter" &&
    event.metaKey !== event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.isComposing &&
    event.keyCode !== 229
  );
}

export function handlePrimaryAction(event: KeyboardEvent<HTMLElement>): boolean {
  if (
    event.defaultPrevented ||
    !isPrimaryActionChord({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      keyCode: event.nativeEvent.keyCode,
      isComposing: event.nativeEvent.isComposing,
    })
  ) {
    return false;
  }

  const dialogs = '[role="dialog"], [role="alertdialog"]';
  const inner = event.target instanceof Element ? event.target.closest(dialogs) : null;

  if (inner && inner !== event.currentTarget.closest(dialogs)) return false;

  const button = event.currentTarget.querySelector<HTMLButtonElement>("button[data-primary]");

  if (!button) return false;

  event.preventDefault();
  event.stopPropagation();

  if (!event.repeat && !button.matches(':disabled, [aria-disabled="true"], [aria-busy="true"]')) {
    button.click();
  }

  return true;
}
