import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import type { useEventEditor } from "../hooks/useEventEditor";
import type { EventEditorKeyboardContext } from "../eventOverlay.types";
import type { EventEditorExCommand } from "./eventEditorCommandLine";

interface UseEventEditorCommandsOptions {
  editor: ReturnType<typeof useEventEditor>;
  keyboard: EventEditorKeyboardContext;
  formRef: RefObject<HTMLFormElement | null>;
  onCancel: () => void;
  vimEnabled: boolean;
}

function hasInvalidPickerDraft(form: HTMLFormElement | null): boolean {
  return Boolean(
    form?.querySelector(
      '[data-editor-field="startDate"] input:invalid, [data-editor-field="endDate"] input:invalid, [data-editor-field="startTime"] input:invalid, [data-editor-field="endTime"] input:invalid',
    ),
  );
}

export function useEventEditorCommands({
  editor,
  keyboard,
  formRef,
  onCancel,
  vimEnabled,
}: UseEventEditorCommandsOptions) {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const executingRef = useRef(false);
  const previousModeRef = useRef(keyboard.mode);
  const [feedback, setFeedback] = useState("");

  const open = useCallback(() => {
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement ? active : null;
    setFeedback("");
    keyboard.setMode("command");
  }, [keyboard]);

  useLayoutEffect(() => {
    const previousMode = previousModeRef.current;
    previousModeRef.current = keyboard.mode;

    if (keyboard.mode === "command") {
      return;
    }

    if (previousMode === "command") {
      const target = returnFocusRef.current;
      const canRestore =
        target?.isConnected && !target.matches(":disabled") && !target.closest("[hidden], [inert]");

      (canRestore
        ? target
        : formRef.current?.querySelector<HTMLElement>('[data-editor-field="title"]')
      )?.focus({ preventScroll: true });
      returnFocusRef.current = null;
    }
  }, [formRef, keyboard.mode]);

  useLayoutEffect(() => {
    if (!vimEnabled && keyboard.mode === "command") {
      keyboard.setMode("insert");
    }
  }, [keyboard, vimEnabled]);

  async function execute(command: EventEditorExCommand) {
    if (editor.saving || executingRef.current) return;

    const form = formRef.current;
    const dirty = editor.dirty || hasInvalidPickerDraft(form);

    if (command === "q" || command === "q!") {
      if (command === "q" && dirty) {
        setFeedback("No write since last change (add ! to override).");
        keyboard.setMode("normal");
        return;
      }

      onCancel();
      return;
    }

    if (!form?.reportValidity()) {
      setFeedback("Check the highlighted event fields before saving.");
      keyboard.setMode("normal");
      return;
    }

    if ((editor.eventId || editor.seriesSaved) && !dirty) {
      if (command === "w") {
        setFeedback("No changes to save.");
        keyboard.setMode("normal");
      } else {
        onCancel();
      }
      return;
    }

    if (editor.occurrence) {
      if (editor.askScope(command === "w" ? "stay" : "close")) setFeedback("");
      else setFeedback(editor.error || "Check the highlighted event fields before saving.");
      keyboard.setMode("normal");
      return;
    }

    executingRef.current = true;
    let saved: boolean;

    try {
      saved = await editor.submit(command === "w" ? "stay" : "close");
    } finally {
      executingRef.current = false;
    }

    if (saved && command === "w") {
      setFeedback("Event saved.");
      keyboard.setMode("normal");
    } else if (!saved) {
      setFeedback(editor.error || "Unable to save event.");
      keyboard.setMode("normal");
    }
  }

  return {
    feedback,
    open,
    execute,
    cancel: () => keyboard.setMode("normal"),
  };
}
