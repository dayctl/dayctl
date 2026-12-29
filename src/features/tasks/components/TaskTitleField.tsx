import { useLayoutEffect, useRef } from "react";
import type { KeyboardEvent } from "react";

import { TASK_TITLE_LIMIT } from "../utils/taskValidation";
import "./TaskTitleField.css";

interface TaskTitleFieldProps {
  label: string;
  initial?: string;
  placeholder?: string;
  onCommit: (title: string, next: boolean) => boolean;
  onCancel: () => void;
}

export function TaskTitleField({
  label,
  initial = "",
  placeholder,
  onCommit,
  onCancel,
}: TaskTitleFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    done.current = false;
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    input.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  function finish(next: boolean) {
    const title = input.current?.value.trim() ?? "";
    if (done.current) return;

    done.current = !(title && title !== initial && onCommit(title, next));
    if (done.current) onCancel();
    else if (input.current) input.current.value = "";
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      finish(true);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      done.current = true;
      onCancel();
    }
  }

  return (
    <input
      ref={input}
      className="task-title-field"
      aria-label={label}
      defaultValue={initial}
      placeholder={placeholder}
      maxLength={TASK_TITLE_LIMIT}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (document.activeElement !== event.currentTarget) finish(false);
      }}
      onPointerDown={(event) => event.stopPropagation()}
    />
  );
}
