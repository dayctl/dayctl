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
    !isPrimaryActionChord({ ...event, isComposing: event.nativeEvent.isComposing })
  ) {
    return false;
  }

  event.preventDefault();
  event.stopPropagation();

  if (!event.repeat) {
    event.currentTarget
      .querySelector<HTMLButtonElement>('[data-primary]:not(:disabled):not([aria-busy="true"])')
      ?.click();
  }

  return true;
}
