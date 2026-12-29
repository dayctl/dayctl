import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  formatPendingKeys,
  hasPendingKeys,
  INITIAL_KEY_STATE,
  resolveKey,
} from "../../../app/keyboard/keyboardEngine";

import { useKeymap } from "../../../app/keyboard/useKeymap";

const EDITOR_TIMEOUT_MS = 1000;

export function useEventEditorSequence() {
  const { editor } = useKeymap();
  const bindingsRef = useRef(editor);
  useLayoutEffect(() => {
    bindingsRef.current = editor;
  });
  const stateRef = useRef(INITIAL_KEY_STATE);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, setPending] = useState("");

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTimer();
    stateRef.current = INITIAL_KEY_STATE;
    setPending("");
  }, [clearTimer]);

  const cancel = useCallback(() => {
    const state = stateRef.current;

    const active = hasPendingKeys(state) && performance.now() - state.at <= EDITOR_TIMEOUT_MS;

    reset();

    return active;
  }, [reset]);

  const resolve = useCallback(
    (token: string, repeat: boolean) => {
      const result = resolveKey(bindingsRef.current, stateRef.current, {
        token,
        mode: "normal",
        repeat,
        now: performance.now(),
      });

      clearTimer();

      stateRef.current = result.state;
      setPending(formatPendingKeys(result.state));

      if (hasPendingKeys(result.state)) {
        const elapsed = performance.now() - result.state.at;
        const remaining = Math.max(0, EDITOR_TIMEOUT_MS - elapsed);

        timeoutRef.current = setTimeout(reset, remaining + 1);
      }

      return result.outcome;
    },
    [clearTimer, reset],
  );

  useEffect(() => {
    window.addEventListener("blur", reset);
    document.addEventListener("focusin", reset);

    return () => {
      window.removeEventListener("blur", reset);
      document.removeEventListener("focusin", reset);
      clearTimer();
    };
  }, [clearTimer, reset]);

  return {
    pending,
    resolve,
    reset,
    cancel,
  };
}

export type EventEditorSequence = ReturnType<typeof useEventEditorSequence>;
